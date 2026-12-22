-- Drives the computed parts of the v2 scorebug from its public view model inputs.
--
-- Score change: the row flashes bright and the new score rolls up from below.
-- The shown score holds until its roll finishes; changes during a roll are
-- coalesced to the latest value and rolled in afterwards.
--
-- 3-pointer: a score that rises by exactly 3 while the bug is settled on air plays
-- the variation `_threeStyle` picks instead: 1 Band, 2 Count, 3 Plus Three, 4 Splash.
-- 0 plays the ordinary roll. A variation owns the reel until its new score lands;
-- a change after that rolls as usual while the variation finishes.
-- What only some variations need stands between `[three:name]` and `[/three:name]`
-- marks, here and in the scene, so that a variation can be dropped whole.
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

-- The numbers a variation drives on one side, by name: `Band` is `_awayBand` or
-- `_homeBand`.
type Numbers = {[string]: Property<number>}
type Reel = {
    input: Property<number>, shown: Property<string>, incoming: Property<string>,
    roll: Property<number>, flash: Property<number>,
    value: number, target: number, elapsed: number, flashElapsed: number, flashPeak: number,
    numbers: Numbers, three: Three?, frame: number,
}
-- A 3-pointer variation, in frames at 60 per second. `name` is the number that
-- shows its parts (1 while it plays) and `drives` the rest. `draw` poses the parts
-- at a frame and `score` the reel; both are at rest on their last frame, `frames`
-- and `lands`. The row flashes to `level` at each of `hits`.
type Hit = { at: number, level: number }
type Three = {
    name: string, drives: {string}, frames: number, lands: number, hits: {Hit},
    draw: (numbers: Numbers, frame: number) -> (),
    score: (reel: Reel, frame: number) -> (),
}
type ShotAlert = { input: Property<string>, alert: Property<number>, level: number, phase: number }
type TabularClock = {
    input: Property<string>, chars: {Property<string>}, spacings: {Property<number>},
    x: Property<number>, face: ClockFace, shown: string?,
}
type Controller = {
    reels: {Reel}, shotAlert: ShotAlert?, clocks: {TabularClock},
    playing: Property<boolean>?, threeStyle: Property<number>?, onAir: number, leaving: number,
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
-- [three:band+plus]
local SPLIT = cubic(0.6, 0, 0.1, 1)
-- [/three:band+plus]
-- [three:band+count+plus]
local SWEEP = cubic(0.4, 0, 0.6, 1)
-- [/three:band+count+plus]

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

-- [three:band+count+plus]
-- `to` rolls up from below as `from` leaves through the top.
local function rollUp(reel: Reel, from: number, to: number, t: number)
    write(reel.shown, if t < 1 then from else to)
    write(reel.incoming, to)
    reel.roll.value = if t < 1 then -ROLL_DISTANCE * easeOut(math.max(0, t)) else 0
end
-- [/three:band+count+plus]

local THREES: {[number]: Three} = {}

-- [three:band]
-- A band in the accent runs from the row's outer end to the score behind an edge
-- light and 3-POINTER rises on it. The new score rolls as the band arrives. The
-- band's tail then follows its head and uncovers the row.
local BAND_WIDTH = 158
local LETTERS = cubic(0.4, 0, 0.2, 1)
THREES[1] = {
    name = 'Band', drives = { 'BandTail', 'BandWidth', 'BandEdge', 'BandLight', 'BandLetters', 'BandSheen' },
    frames = 80, lands = 33, hits = { { at = 8, level = 1 } },
    draw = function(numbers: Numbers, frame: number)
        local head = move(frame, 0, 16, 0, BAND_WIDTH, SPLIT)
        -- The tail runs on past the head, so the last of the band leaves at speed.
        local tail = move(frame, 62, 80, 0, BAND_WIDTH + 10, SPLIT)
        put(numbers, 'BandTail', tail)
        put(numbers, 'BandWidth', math.max(0, head - tail))
        put(numbers, 'BandEdge', if frame < 40 then head else tail)
        put(numbers, 'BandLight', if frame < 40
            then move(frame, 12, 22, 1, 0, SWEEP)
            else move(frame, 60, 64, 0, 1, SWEEP) * move(frame, 69, 77, 1, 0, SWEEP))
        put(numbers, 'BandLetters', move(frame, 3, 24, -0.4, 1, LETTERS))
        put(numbers, 'BandSheen', move(frame, 26, 58, -60, 220, SWEEP))
    end,
    score = function(reel: Reel, frame: number)
        rollUp(reel, reel.value, reel.target, (frame - 8) / 25)
    end,
}
-- [/three:band]

-- [three:count]
-- The score climbs one point at a time in three quick beats, and with each beat a
-- slash in the accent rises beside it.
local BEAT = 9
local EASE_OUT = cubic(0.16, 1, 0.3, 1)
local EASE_IN = cubic(0.7, 0, 0.84, 0)
THREES[2] = {
    name = 'Count', drives = { 'Details', 'Slash1', 'Slash2', 'Slash3' },
    frames = 64, lands = 3 * BEAT,
    hits = { { at = 0, level = 0.5 }, { at = BEAT, level = 0.5 }, { at = 2 * BEAT, level = 1 } },
    draw = function(numbers: Numbers, frame: number)
        put(numbers, 'Details', if frame < 40 then move(frame, 0, 4, 1, 0, SWEEP) else move(frame, 54, 64, 0, 1, SWEEP))
        for i = 1, 3 do
            local start = (i - 1) * BEAT
            put(numbers, 'Slash' .. i, if frame < 40
                then move(frame, start, start + 10, 82, 0, EASE_OUT)
                else move(frame, 43 + 3 * (i - 1), 53 + 3 * (i - 1), 0, -82, EASE_IN))
        end
    end,
    score = function(reel: Reel, frame: number)
        local step = math.min(2, math.floor(frame / BEAT))
        rollUp(reel, reel.value + step, reel.value + step + 1, frame / BEAT - step)
    end,
}
-- [/three:count]

-- [three:plus]
-- A plate marked +3 slides out of the seam and pushes the old score inward, so the
-- row reads as a sum. It draws back and the score follows it home as the new total.
local PLATE_WIDTH = 64
THREES[3] = {
    name = 'Plus', drives = { 'Details', 'ScoreX', 'PlusX', 'PlusLight' },
    frames = 56, lands = 49, hits = { { at = 29, level = 1 } },
    draw = function(numbers: Numbers, frame: number)
        local out = move(frame, 0, 13, 0, 1, SPLIT) - move(frame, 28, 42, 0, 1, SPLIT)
        put(numbers, 'ScoreX', 112 - PLATE_WIDTH * out)
        -- The plate starts and ends clear of the seam, so it leaves at speed.
        put(numbers, 'PlusX', 244 - (PLATE_WIDTH + 10) * out)
        put(numbers, 'PlusLight', if frame < 26 then move(frame, 11, 21, 1, 0, SWEEP) else move(frame, 26, 30, 0, 1, SWEEP))
        put(numbers, 'Details', if frame < 26 then move(frame, 0, 4, 1, 0, SWEEP) else move(frame, 44, 56, 0, 1, SWEEP))
    end,
    score = function(reel: Reel, frame: number)
        rollUp(reel, reel.value, reel.target, (frame - 29) / 20)
    end,
}
-- [/three:plus]

-- [three:splash]
-- A ball in the accent arcs over the row into the score. A disc bursts from it
-- over the old score, opens on the new one and runs out along the row as an arc,
-- with two thinner arcs behind it.
local SHOT = 22
local BURST = cubic(0.2, 0.5, 0.5, 1)
local function burst(frame: number, start: number): number
    return move(frame, start, start + 34, 0, 250, BURST)
end
THREES[4] = {
    name = 'Splash',
    drives = {
        'SplashBallX', 'SplashBallY', 'SplashTail', 'SplashSpan',
        'SplashArc1', 'SplashArc2', 'SplashArc3', 'SplashWidth1', 'SplashWidth2', 'SplashWidth3',
    },
    frames = 54, lands = SHOT + 5, hits = { { at = SHOT + 4, level = 0.6 } },
    draw = function(numbers: Numbers, frame: number)
        -- The scene's trail is this same curve: x runs evenly, y is its cubic.
        local t = math.min(1, frame / SHOT)
        local r = 1 - t
        local ball = -10 + 213 * t
        local tail = -10 + 213 * math.min(1, math.max(0, (frame - 8) / (SHOT - 4)))
        put(numbers, 'SplashBallX', if frame < SHOT then ball else -10)
        put(numbers, 'SplashBallY', 66 * r * r * r + 3 * r * r * t - 24 * r * t * t + 34 * t * t * t)
        put(numbers, 'SplashTail', tail)
        put(numbers, 'SplashSpan', ball - tail)
        -- The disc's outer edge leads its inner edge; the first arc's stroke spans both.
        local outer = burst(frame, SHOT - 1)
        local inner = burst(frame, SHOT + 5)
        put(numbers, 'SplashArc1', outer + inner)
        put(numbers, 'SplashWidth1', outer - inner)
        -- The thinner arcs show once they are clear of the score.
        for i = 2, 3 do
            local radius = burst(frame, SHOT + 1 + 4 * i)
            put(numbers, 'SplashArc' .. i, 2 * radius)
            put(numbers, 'SplashWidth' .. i, (if i == 2 then 8 else 4) * math.min(1, math.max(0, (radius - 36) / 10)))
        end
    end,
    score = function(_reel: Reel, _frame: number) end,
}
-- [/three:splash]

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
            for _, three in pairs(THREES) do
                for _, name in ipairs({ three.name, table.unpack(three.drives) }) do
                    local number = vm:getNumber('_' .. side .. name)
                    if number then numbers[name] = number end
                end
            end
            table.insert(self.reels, {
                input = input, shown = shown, incoming = incoming, roll = roll, flash = flash,
                value = initial, target = initial,
                elapsed = ROLL_DURATION, flashElapsed = FLASH_RISE + FLASH_DECAY, flashPeak = 1,
                numbers = numbers, three = nil, frame = 0,
            })
        end
    end
    self.playing = vm:getBoolean('isPlaying')
    self.threeStyle = vm:getNumber('_threeStyle')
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

-- The new score is in: the reel takes changes again.
local function land(reel: Reel)
    reel.value = reel.target
    write(reel.shown, reel.value)
    reel.roll.value = 0
end

local function endThree(reel: Reel, three: Three)
    three.draw(reel.numbers, three.frames)
    put(reel.numbers, three.name, 0)
    if reel.frame < three.lands then land(reel) end
    reel.three = nil
end

local function advanceThree(reel: Reel, three: Three, seconds: number)
    local before = reel.frame
    local frame = before + seconds * 60
    for _, hit in ipairs(three.hits) do
        if before <= hit.at and frame > hit.at then
            reel.flashElapsed = 0
            reel.flashPeak = hit.level
        end
    end
    if before < three.lands then
        if frame < three.lands then three.score(reel, frame) else land(reel) end
    end
    reel.frame = frame
    if frame >= three.frames then
        endThree(reel, three)
    else
        three.draw(reel.numbers, frame)
    end
end

-- `three` is the variation a 3-pointer plays now, if any.
local function advanceReel(reel: Reel, three: Three?, seconds: number)
    local playing = reel.three
    if reel.elapsed >= ROLL_DURATION and (playing == nil or reel.frame >= playing.lands) then
        local requested = wholeScore(reel.input.value)
        if requested ~= reel.value then
            reel.target = requested
            if three and playing == nil and requested == reel.value + 3 then
                playing = three
                reel.three = three
                reel.frame = 0
                put(reel.numbers, three.name, 1)
            else
                reel.incoming.value = tostring(requested)
                reel.elapsed = 0
                reel.flashElapsed = 0
                reel.flashPeak = 1
            end
        end
    end
    if playing then advanceThree(reel, playing, seconds) end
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

-- The variation a 3-pointer plays now. Off air it is none: scores set before a take
-- or during the intro only roll. A variation still running as the bug leaves plays
-- on under the outro and is cleared once the block has closed.
local function advanceOnAir(self: Controller, seconds: number): Three?
    local playing, style = self.playing, self.threeStyle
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
                local three = reel.three
                if three then endThree(reel, three) end
            end
        end
    end
    return if style and self.onAir > SETTLED then THREES[style.value] else nil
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
    local three = advanceOnAir(self, seconds)
    for _, reel in ipairs(self.reels) do
        advanceReel(reel, three, seconds)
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
        reels = {}, shotAlert = nil, clocks = {}, playing = nil, threeStyle = nil, onAir = 0, leaving = 0,
        init = init, advance = advance,
    }
end
