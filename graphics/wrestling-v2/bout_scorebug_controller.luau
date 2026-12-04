-- Drives the computed parts of the wrestling bout scorebug from its public view model inputs.
--
-- Score change: the row flashes bright and the new score rolls up from below, as on
-- the basketball scorebug. A score that appears or clears (a new pair, between bouts)
-- is set at once, with no roll and no flash. Changes during a roll are coalesced to
-- the latest value and rolled in afterwards.
--
-- Call: while `awayCall` or `homeCall` is non-empty its text crossfades in over the
-- rank and surname and the row stays brightened. The last call is kept while it
-- fades out.
--
-- Centre: while `centerText` is non-empty it crossfades in over the clock and the
-- riding-time cell (a result such as DEC 8-5, or the next weight between bouts).
--
-- Rank: `awayRank` and `homeRank` take digits, with or without a leading #; blank
-- is unranked and the run collapses, so the surname moves left.
--
-- Clock and riding time: tabular figures, split into one text run per character
-- and padded to the widest digit by each run's letter spacing (Zuume has no tnum).

local ROLL_DURATION = 0.42
local ROLL_DISTANCE = 64
local FLASH_RISE = 0.06
local FLASH_DECAY = 0.55
local CALL_GLOW = 0.7
local SWAP_DURATION = 0.18
local LIT_DURATION = 0.25
-- The riding cell slides in (and the clock eases left to make room) over this long.
local SLIDE_DURATION = 0.5
local NEUTRAL_RIDING = 0.4

-- Digit advances in font units (1000 per em), the widest as the cell, and the
-- size each clock is set at.
type ClockFace = { advance: {[number]: number}, cell: number, size: number }
local CLOCK_FACE: ClockFace = {
    advance = { [0] = 373, 236, 369, 369, 355, 371, 375, 316, 371, 375 }, cell = 375, size = 62,
} -- Zuume Bold
local RIDING_FACE: ClockFace = {
    advance = { [0] = 383, 227, 371, 379, 332, 375, 384, 307, 381, 384 }, cell = 384, size = 30,
} -- Zuume Regular
local CLOCK_TRACKING = 0.5
local CLOCK_SLOTS = 5
local RIDING_SLOTS = 4

type Row = {
    score: Property<string>, shown: Property<string>, incoming: Property<string>,
    roll: Property<number>, flash: Property<number>,
    call: Property<string>, callText: Property<string>, callLevel: Property<number>,
    rank: Property<string>, rankText: Property<string>,
    value: string, target: string, elapsed: number, flashElapsed: number, level: number,
}
type Swap = { input: Property<string>, text: Property<string>, level: Property<number>, current: number }
type Riding = {
    away: Property<boolean>, home: Property<boolean>, lit: Property<number>, current: number,
    shown: Property<number>?, slide: number,
}
type TabularClock = {
    input: Property<string>, chars: {Property<string>}, spacings: {Property<number>},
    x: Property<number>, face: ClockFace, shown: string?,
}
type Controller = { rows: {Row}, center: Swap?, riding: Riding?, clocks: {TabularClock} }

local function trim(text: string): string
    return string.match(text, '^%s*(.-)%s*$') or ''
end

local function rankText(raw: string): string
    local digits = trim(raw)
    if string.sub(digits, 1, 1) == '#' then digits = trim(string.sub(digits, 2)) end
    if digits == '' then return '' end
    -- After the surname, so every surname starts at the same edge, ranked or not.
    return ' #' .. digits
end

-- Cubic ease-in-out: for a move that both starts and stops in view.
local function easeInOut(t: number): number
    if t < 0.5 then return 4 * t * t * t end
    local inverse = -2 * t + 2
    return 1 - inverse * inverse * inverse / 2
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

local function approach(current: number, goal: number, step: number): number
    if current < goal then return math.min(goal, current + step) end
    return math.max(goal, current - step)
end

local function setNumber(property: Property<number>, value: number)
    if property.value ~= value then property.value = value end
end

local function setString(property: Property<string>, value: string)
    if property.value ~= value then property.value = value end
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

local function bindRow(vm: ViewModel, side: string): Row?
    local score = vm:getString(side .. 'Score')
    local shown = vm:getString('_' .. side .. 'Shown')
    local incoming = vm:getString('_' .. side .. 'Incoming')
    local roll = vm:getNumber('_' .. side .. 'Roll')
    local flash = vm:getNumber('_' .. side .. 'Flash')
    local call = vm:getString(side .. 'Call')
    local callText = vm:getString('_' .. side .. 'CallText')
    local callLevel = vm:getNumber('_' .. side .. 'CallLevel')
    local rank = vm:getString(side .. 'Rank')
    local rankRun = vm:getString('_' .. side .. 'RankText')
    if not (score and shown and incoming and roll and flash and call and callText and callLevel and rank and rankRun) then
        return nil
    end
    local initial = trim(score.value)
    shown.value = initial
    incoming.value = initial
    roll.value = 0
    local calling = trim(call.value)
    if calling ~= '' then callText.value = calling end
    local level = if calling ~= '' then 1 else 0
    callLevel.value = level
    flash.value = level * CALL_GLOW
    rankRun.value = rankText(rank.value)
    return {
        score = score, shown = shown, incoming = incoming, roll = roll, flash = flash,
        call = call, callText = callText, callLevel = callLevel, rank = rank, rankText = rankRun,
        value = initial, target = initial,
        elapsed = ROLL_DURATION, flashElapsed = FLASH_RISE + FLASH_DECAY, level = level,
    }
end

local function init(self: Controller, context: Context): boolean
    local vm = context:viewModel()
    if vm == nil then return true end
    for _, side in ipairs({'away', 'home'}) do
        local row = bindRow(vm, side)
        if row then table.insert(self.rows, row) end
    end
    local centerInput = vm:getString('centerText')
    local centerText = vm:getString('_centerText')
    local centerLevel = vm:getNumber('_centerLevel')
    if centerInput and centerText and centerLevel then
        local showing = trim(centerInput.value)
        if showing ~= '' then centerText.value = showing end
        local level = if showing ~= '' then 1 else 0
        centerLevel.value = level
        self.center = { input = centerInput, text = centerText, level = centerLevel, current = level }
    end
    local away = vm:getBoolean('awayRiding')
    local home = vm:getBoolean('homeRiding')
    local lit = vm:getNumber('_ridingLit')
    if away and home and lit then
        local level = if away.value or home.value then 1 else NEUTRAL_RIDING
        lit.value = level
        local shown = vm:getNumber('_ridingShown')
        local slide = if away.value or home.value then 1 else 0
        if shown then shown.value = slide end
        self.riding = { away = away, home = home, lit = lit, current = level, shown = shown, slide = slide }
    end
    local clock = bindClock(vm, 'clock', 'clock', CLOCK_SLOTS, CLOCK_FACE)
    if clock then table.insert(self.clocks, clock) end
    local ridingClock = bindClock(vm, 'ridingTime', 'riding', RIDING_SLOTS, RIDING_FACE)
    if ridingClock then table.insert(self.clocks, ridingClock) end
    return true
end

local function advanceRow(row: Row, seconds: number)
    if row.elapsed >= ROLL_DURATION then
        local requested = trim(row.score.value)
        if requested ~= row.value then
            if requested == '' or row.value == '' then
                row.value = requested
                row.target = requested
                row.shown.value = requested
                row.incoming.value = requested
            else
                row.target = requested
                row.incoming.value = requested
                row.elapsed = 0
                row.flashElapsed = 0
            end
        end
    end
    if row.elapsed < ROLL_DURATION then
        row.elapsed = math.min(ROLL_DURATION, row.elapsed + seconds)
        row.roll.value = -ROLL_DISTANCE * easeOut(row.elapsed / ROLL_DURATION)
        if row.elapsed >= ROLL_DURATION then
            row.value = row.target
            row.shown.value = row.value
            row.roll.value = 0
        end
    end
    if row.flashElapsed < FLASH_RISE + FLASH_DECAY then
        row.flashElapsed = math.min(FLASH_RISE + FLASH_DECAY, row.flashElapsed + seconds)
    end

    local calling = trim(row.call.value)
    if calling ~= '' then setString(row.callText, calling) end
    row.level = approach(row.level, if calling ~= '' then 1 else 0, seconds / SWAP_DURATION)
    setNumber(row.callLevel, row.level)
    local pulse = if row.flashElapsed < FLASH_RISE + FLASH_DECAY then flashLevel(row.flashElapsed) else 0
    setNumber(row.flash, math.max(pulse, row.level * CALL_GLOW))

    setString(row.rankText, rankText(row.rank.value))
end

local function advanceSwap(swap: Swap, seconds: number)
    local showing = trim(swap.input.value)
    if showing ~= '' then setString(swap.text, showing) end
    swap.current = approach(swap.current, if showing ~= '' then 1 else 0, seconds / SWAP_DURATION)
    setNumber(swap.level, swap.current)
end

local function advanceRiding(riding: Riding, seconds: number)
    local goal = if riding.away.value or riding.home.value then 1 else NEUTRAL_RIDING
    riding.current = approach(riding.current, goal, seconds * (1 - NEUTRAL_RIDING) / LIT_DURATION)
    setNumber(riding.lit, riding.current)
    -- No riding time on either side: the cell is away and the clock centred.
    riding.slide = approach(riding.slide, if riding.away.value or riding.home.value then 1 else 0, seconds / SLIDE_DURATION)
    if riding.shown then setNumber(riding.shown, easeInOut(riding.slide)) end
end

local function advance(self: Controller, seconds: number): boolean
    for _, row in ipairs(self.rows) do
        advanceRow(row, seconds)
    end
    local center = self.center
    if center then advanceSwap(center, seconds) end
    local riding = self.riding
    if riding then advanceRiding(riding, seconds) end
    for _, clock in ipairs(self.clocks) do
        if clock.input.value ~= clock.shown then
            layoutClock(clock, clock.input.value)
        end
    end
    return true
end

return function(): Node<Controller>
    return { rows = {}, center = nil, riding = nil, clocks = {}, init = init, advance = advance }
end
