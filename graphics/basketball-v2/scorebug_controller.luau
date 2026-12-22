-- Drives the computed parts of the v2 scorebug from its public view model inputs.
--
-- Score change: the row flashes bright and the new score rolls up from below.
-- The shown score holds until its roll finishes; changes during a roll are
-- coalesced to the latest value and rolled in afterwards.
--
-- 3-pointer: a score that rises by exactly 3 while the bug is settled on air plays an
-- animation instead. A ball arcs into the score, bursts into a +3 plate that covers
-- it, and the plate slides away from the new score. It owns the reel until the plate
-- is gone; changes in between wait, then roll in as usual.
--
-- Shot clock: at 5 seconds or fewer the red alert cell fades in and pulses once
-- per second.
--
-- Game and shot clocks: tabular figures. Zuume has no tnum feature and its
-- digits vary in width, so each clock is split into one text run per character
-- and each digit is padded to the widest digit's width by its run's letter
-- spacing.

local ROLL_DURATION = 0.42
local ROLL_DISTANCE = 64
local FLASH_RISE = 0.06
local FLASH_DECAY = 0.55
local ALERT_THRESHOLD = 5
local ALERT_FADE = 0.2
local PULSE_PERIOD = 1.0
-- A 3-pointer counts once the bug has been on air this long: the intro, and the
-- outro before it when the bug is taken straight back.
local SETTLED = 1.5
-- How long the outro shows after `isPlaying` drops.
local OUTRO = 0.4

-- Digit advances in font units (1000 per em), the widest as the cell, and the
-- size each clock is set at.
type ClockFace = { advance: {[number]: number}, cell: number, size: number }
local GAME_CLOCK_FACE: ClockFace = {
    advance = { [0] = 373, 236, 369, 369, 355, 371, 375, 316, 371, 375 }, cell = 375, size = 62,
} -- Zuume Bold
local SHOT_CLOCK_FACE: ClockFace = {
    advance = { [0] = 383, 227, 371, 379, 332, 375, 384, 307, 381, 384 }, cell = 384, size = 41,
} -- Zuume Regular
local CLOCK_TRACKING = 0.5
local GAME_CLOCK_SLOTS = 5
local SHOT_CLOCK_SLOTS = 2

-- The numbers the 3-pointer drives on one side, by name: `Burst` is `_awayBurst` or
-- `_homeBurst`.
type Numbers = {[string]: Property<number>}
type Reel = {
    input: Property<number>, shown: Property<string>, incoming: Property<string>,
    roll: Property<number>, flash: Property<number>,
    value: number, target: number, elapsed: number, flashElapsed: number, flashPeak: number,
    -- The 3-pointer's frame, at 60 per second; nil while none plays.
    numbers: Numbers, three: number?,
}
type ShotAlert = { input: Property<string>, alert: Property<number>, level: number, phase: number }
type TabularClock = {
    input: Property<string>, chars: {Property<string>}, spacings: {Property<number>},
    x: Property<number>, face: ClockFace, shown: string?,
}
type Controller = {
    reels: {Reel}, shotAlert: ShotAlert?, clocks: {TabularClock},
    playing: Property<boolean>?, onAir: number, leaving: number,
}

local function wholeScore(value: number): number
    if value ~= value or math.abs(value) == math.huge then return 0 end
    return math.max(0, math.floor(value))
end

-- Cubic ease-out: quick departure, visible settle.
local function easeOut(t: number): number
    local inverse = 1 - t
    return 1 - inverse * inverse * inverse
end

local function flashLevel(elapsed: number): number
    if elapsed < FLASH_RISE then return elapsed / FLASH_RISE end
    local t = math.min(1, (elapsed - FLASH_RISE) / FLASH_DECAY)
    return (1 - t) * (1 - t)
end

-- The timelines' cubic eases, as the reel and the clocks have no timeline.
type Ease = (t: number) -> number
local function cubic(x1: number, y1: number, x2: number, y2: number): Ease
    local function at(a: number, b: number, s: number): number
        local r = 1 - s
        return 3 * r * r * s * a + 3 * r * s * s * b + s * s * s
    end
    return function(t: number): number
        local low, high = 0, 1
        for _ = 1, 20 do
            local middle = (low + high) / 2
            if at(x1, x2, middle) < t then low = middle else high = middle end
        end
        return at(y1, y2, (low + high) / 2)
    end
end
local SLIDE = cubic(0.5, 0, 0.5, 1)
local EASE_OUT = cubic(0.16, 1, 0.3, 1)
local BURST = cubic(0.2, 0.5, 0.5, 1)

-- A move from `from` to `to` between two frames, held on either side of them.
local function move(frame: number, start: number, stop: number, from: number, to: number, ease: Ease): number
    if frame <= start then return from end
    if frame >= stop then return to end
    return from + (to - from) * ease((frame - start) / (stop - start))
end

local function put(numbers: Numbers, name: string, value: number)
    local property = numbers[name]
    if property and property.value ~= value then property.value = value end
end

local function write(text: Property<string>, value: number)
    local figure = tostring(value)
    if text.value ~= figure then text.value = figure end
end

-- The 3-pointer, in frames: the ball lands, the plate covers the score, and the plate
-- slides from the score into the seam beside the clock.
local THREE_LANDS = 22
local THREE_COVERED = 28
local THREE_SLIDES = 64
local THREE_ENDS = 84
local BALL_RADIUS = 9
-- The bare row kept between the accent and the white content.
local GAP = 4
-- The plate's left edge over the score, and clear of the row's inner end, so that it
-- leaves at speed.
local PLATE_X = 156
local PLATE_GONE = 244
-- The score window in the row.
local SCORE_X = 112
local SCORE_WIDTH = 122
local THREE_NUMBERS = {
    'Three', 'BallX', 'BallY', 'TrailX', 'TrailWidth', 'Knockout', 'Burst',
    'Ring1', 'Ring1Width', 'Ring2', 'Ring2Width', 'PlateX', 'LabelScale', 'ScoreWidth',
}

local function drawRing(numbers: Numbers, name: string, frame: number, start: number, width: number)
    local t = move(frame, start, start + 30, 0, 1, BURST)
    put(numbers, name, 2 * (40 + 190 * t))
    put(numbers, name .. 'Width', if frame > start then width * (1 - t) else 0)
end

local function drawThree(numbers: Numbers, frame: number)
    local covered = frame >= THREE_COVERED
    -- The scene's trail is this same curve: x runs evenly, y is its cubic.
    local t = math.min(1, frame / THREE_LANDS)
    local r = 1 - t
    local ball = -10 + 213 * t
    local tail = -10 + 213 * math.min(1, math.max(0, (frame - 8) / (THREE_LANDS - 4)))
    put(numbers, 'BallX', if covered then -10 else ball)
    put(numbers, 'BallY', 66 * r * r * r + 3 * r * r * t - 24 * r * t * t + 34 * t * t * t)
    put(numbers, 'TrailX', tail)
    put(numbers, 'TrailWidth', ball - tail)
    -- The burst grows out of the ball until it has uncovered the whole plate.
    local radius = move(frame, THREE_LANDS, THREE_COVERED, BALL_RADIUS, 60, BURST)
    put(numbers, 'Burst', if frame >= THREE_LANDS then 2 * radius else 0)
    -- The gap round the ball widens as it lands and clears the old score from under it,
    -- so that a white ball lands on the row and not on white figures.
    local gap = move(frame, THREE_LANDS - 4, THREE_LANDS, GAP, 26, SLIDE)
    put(numbers, 'Knockout', if covered then 0 else 2 * (radius + gap))
    put(numbers, 'LabelScale', move(frame, THREE_LANDS, THREE_LANDS + 14, 0, 1, EASE_OUT))
    drawRing(numbers, 'Ring1', frame, THREE_LANDS + 3, 8)
    drawRing(numbers, 'Ring2', frame, THREE_LANDS + 8, 5)
    -- Under the plate the score is cut away, and comes back behind its trailing edge.
    local plate = move(frame, THREE_SLIDES, THREE_ENDS, PLATE_X, PLATE_GONE, SLIDE)
    put(numbers, 'PlateX', plate)
    put(numbers, 'ScoreWidth', if covered then math.min(SCORE_WIDTH, plate - GAP - SCORE_X) else SCORE_WIDTH)
end

-- Half the space a character gives up against a digit cell, in pixels.
local function digitPad(face: ClockFace, char: string): number
    local digit = tonumber(char)
    if digit == nil or #char ~= 1 then return 0 end
    return (face.cell - face.advance[digit]) * face.size / 1000 / 2
end

-- Letter spacing follows a glyph, so each run carries its own glyph's trailing
-- pad and the next glyph's leading pad. The first glyph's leading pad has no
-- run before it; centred text loses half of it, so the text shifts by that.
local function layoutClock(clock: TabularClock, text: string)
    local slots = #clock.chars
    local count = math.min(#text, slots)
    for i = 1, slots do
        local char = if i < slots then string.sub(text, i, i) else string.sub(text, i)
        clock.chars[i].value = char
        local nextChar = if i < count then string.sub(text, i + 1, i + 1) else ''
        clock.spacings[i].value = CLOCK_TRACKING + digitPad(clock.face, char) + digitPad(clock.face, nextChar)
    end
    clock.x.value = digitPad(clock.face, string.sub(text, 1, 1)) / 2
    clock.shown = text
end

-- The clock's runs are `_<prefix>Char<n>`, spaced by `_<prefix>Spacing<n>`,
-- and its text is shifted by `_<prefix>X`.
local function bindClock(vm: ViewModel, inputName: string, prefix: string, slots: number, face: ClockFace): TabularClock?
    local input = vm:getString(inputName)
    local x = vm:getNumber('_' .. prefix .. 'X')
    local chars, spacings = {}, {}
    for i = 1, slots do
        local char = vm:getString('_' .. prefix .. 'Char' .. i)
        local spacing = vm:getNumber('_' .. prefix .. 'Spacing' .. i)
        if char and spacing then
            table.insert(chars, char)
            table.insert(spacings, spacing)
        end
    end
    if input == nil or x == nil or #chars ~= slots then return nil end
    return { input = input, chars = chars, spacings = spacings, x = x, face = face, shown = nil }
end

local function init(self: Controller, context: Context): boolean
    local vm = context:viewModel()
    if vm == nil then return true end
    for _, side in ipairs({'away', 'home'}) do
        local input = vm:getNumber(side .. 'Score')
        local shown = vm:getString('_' .. side .. 'Shown')
        local incoming = vm:getString('_' .. side .. 'Incoming')
        local roll = vm:getNumber('_' .. side .. 'Roll')
        local flash = vm:getNumber('_' .. side .. 'Flash')
        if input and shown and incoming and roll and flash then
            local initial = wholeScore(input.value)
            shown.value = tostring(initial)
            incoming.value = tostring(initial)
            roll.value = 0
            flash.value = 0
            local numbers: Numbers = {}
            for _, name in ipairs(THREE_NUMBERS) do
                local number = vm:getNumber('_' .. side .. name)
                if number then numbers[name] = number end
            end
            table.insert(self.reels, {
                input = input, shown = shown, incoming = incoming, roll = roll, flash = flash,
                value = initial, target = initial,
                elapsed = ROLL_DURATION, flashElapsed = FLASH_RISE + FLASH_DECAY, flashPeak = 1,
                numbers = numbers, three = nil,
            })
        end
    end
    self.playing = vm:getBoolean('isPlaying')
    local shotInput = vm:getString('shotClock')
    local alert = vm:getNumber('_shotAlert')
    if shotInput and alert then
        alert.value = 0
        self.shotAlert = { input = shotInput, alert = alert, level = 0, phase = 0 }
    end
    local gameClock = bindClock(vm, 'clock', 'clock', GAME_CLOCK_SLOTS, GAME_CLOCK_FACE)
    if gameClock then table.insert(self.clocks, gameClock) end
    local shotClock = bindClock(vm, 'shotClock', 'shot', SHOT_CLOCK_SLOTS, SHOT_CLOCK_FACE)
    if shotClock then table.insert(self.clocks, shotClock) end
    return true
end

-- The new score is in.
local function land(reel: Reel)
    reel.value = reel.target
    write(reel.shown, reel.value)
    reel.roll.value = 0
end

local function endThree(reel: Reel)
    drawThree(reel.numbers, THREE_ENDS)
    put(reel.numbers, 'Three', 0)
    land(reel)
    reel.three = nil
end

local function advanceThree(reel: Reel, before: number, seconds: number)
    local frame = before + seconds * 60
    if before <= THREE_LANDS and frame > THREE_LANDS then
        reel.flashElapsed = 0
        reel.flashPeak = 0.6
    end
    if frame >= THREE_ENDS then
        endThree(reel)
        return
    end
    if before < THREE_COVERED and frame >= THREE_COVERED then land(reel) end
    drawThree(reel.numbers, frame)
    reel.three = frame
end

local function advanceReel(reel: Reel, settled: boolean, seconds: number)
    if reel.elapsed >= ROLL_DURATION and reel.three == nil then
        local requested = wholeScore(reel.input.value)
        if requested ~= reel.value then
            reel.target = requested
            if settled and requested == reel.value + 3 then
                reel.three = 0
                put(reel.numbers, 'Three', 1)
            else
                reel.incoming.value = tostring(requested)
                reel.elapsed = 0
                reel.flashElapsed = 0
                reel.flashPeak = 1
            end
        end
    end
    local three = reel.three
    if three then advanceThree(reel, three, seconds) end
    if reel.elapsed < ROLL_DURATION then
        reel.elapsed = math.min(ROLL_DURATION, reel.elapsed + seconds)
        reel.roll.value = -ROLL_DISTANCE * easeOut(reel.elapsed / ROLL_DURATION)
        if reel.elapsed >= ROLL_DURATION then land(reel) end
    end
    if reel.flashElapsed < FLASH_RISE + FLASH_DECAY then
        reel.flashElapsed = math.min(FLASH_RISE + FLASH_DECAY, reel.flashElapsed + seconds)
        reel.flash.value = reel.flashPeak * flashLevel(reel.flashElapsed)
    end
end

-- Whether a 3-pointer may play now. Scores set before a take or during the intro only
-- roll. One still playing as the bug leaves plays on under the outro and is cleared
-- once the block has closed.
local function advanceOnAir(self: Controller, seconds: number): boolean
    local playing = self.playing
    if playing and playing.value then
        self.onAir += seconds
    elseif self.onAir > 0 then
        self.onAir = 0
        self.leaving = OUTRO
    end
    if self.leaving > 0 then
        self.leaving -= seconds
        if self.leaving <= 0 then
            for _, reel in ipairs(self.reels) do
                if reel.three then endThree(reel) end
            end
        end
    end
    return self.onAir > SETTLED
end

local function advanceShotAlert(shot: ShotAlert, seconds: number)
    local remaining = tonumber(shot.input.value)
    local alerting = remaining ~= nil and remaining >= 0 and remaining <= ALERT_THRESHOLD
    local step = seconds / ALERT_FADE
    if alerting then
        shot.level = math.min(1, shot.level + step)
        shot.phase = (shot.phase + seconds / PULSE_PERIOD) % 1
    else
        shot.level = math.max(0, shot.level - step)
        if shot.level == 0 then shot.phase = 0 end
    end
    -- Peaks at the start of each period, so the pulse lands as the digit changes.
    local beat = 0.5 + 0.5 * math.cos(shot.phase * 2 * math.pi)
    shot.alert.value = shot.level * (0.7 + 0.3 * beat)
end

local function advance(self: Controller, seconds: number): boolean
    local settled = advanceOnAir(self, seconds)
    for _, reel in ipairs(self.reels) do
        advanceReel(reel, settled, seconds)
    end
    local shot = self.shotAlert
    if shot then
        advanceShotAlert(shot, seconds)
    end
    for _, clock in ipairs(self.clocks) do
        if clock.input.value ~= clock.shown then
            layoutClock(clock, clock.input.value)
        end
    end
    return true
end

return function(): Node<Controller>
    return {
        reels = {}, shotAlert = nil, clocks = {}, playing = nil, onAir = 0, leaving = 0,
        init = init, advance = advance,
    }
end
