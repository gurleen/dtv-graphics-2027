-- Drives the computed parts of the v2 Bout Matchup lower third from its public view model
-- inputs.
--
-- Title: the tab above the weight cell shows only when `title` is not blank.
--
-- Rank: a side's rank and `NATIONAL RANK` show only beside a rank. An unranked side's name
-- and record take the rank's room, so a long name shrinks less.
--
-- Record: the gap between a side's record and its detail shows only when both are set.
--
-- Images: the projector binds a 1 x 1 blank image for a missing one. A side with a blank
-- headshot shows its team logo instead, and a blank sponsor logo hides `PRESENTED BY`.
-- An image reads 0 wide until it decodes; a value waits for it rather than guess.
--
-- Changes settle smoothly (exponential approach) rather than jumping, so an operator can
-- edit the graphic on air. The first frame takes every value directly.

local SETTLE_TIME = 0.07
local NAME_WIDTH_RANKED = 408
local NAME_WIDTH_UNRANKED = 556

-- Text that shows only when every value it names is not blank.
local JOINS = {
    { needs = { 'awayRecord', 'awayDetail' }, output = '_awayRecordGap', text = '   ' },
    { needs = { 'homeRecord', 'homeDetail' }, output = '_homeRecordGap', text = '   ' },
}

-- Numbers that ease to `shown` when every value they name is not blank, else to `hidden`.
local SWITCHES = {
    { needs = { 'title' }, output = '_titleOpacity', shown = 1, hidden = 0 },
    { needs = { 'awayRank' }, output = '_awayRankOpacity', shown = 1, hidden = 0 },
    { needs = { 'homeRank' }, output = '_homeRankOpacity', shown = 1, hidden = 0 },
    { needs = { 'awayRank' }, output = '_awayNameWidth', shown = NAME_WIDTH_RANKED, hidden = NAME_WIDTH_UNRANKED },
    { needs = { 'homeRank' }, output = '_homeNameWidth', shown = NAME_WIDTH_RANKED, hidden = NAME_WIDTH_UNRANKED },
}

-- Numbers that ease to `shown` while the image is a real one, else to `hidden`.
local IMAGE_SWITCHES = {
    { image = 'awayHeadshot', output = '_awayHeadshotOpacity', shown = 1, hidden = 0 },
    { image = 'awayHeadshot', output = '_awayLogoOpacity', shown = 0, hidden = 1 },
    { image = 'homeHeadshot', output = '_homeHeadshotOpacity', shown = 1, hidden = 0 },
    { image = 'homeHeadshot', output = '_homeLogoOpacity', shown = 0, hidden = 1 },
    { image = 'sponsorLogo', output = '_sponsorOpacity', shown = 1, hidden = 0 },
}

type Eased = { output: Property<number>, target: number }
type Join = { needs: {Property<string>}, output: Property<string>, text: string }
type Switch = { needs: {Property<string>}, eased: Eased, shown: number, hidden: number }
type ImageSwitch = { image: Property<Image?>, eased: Eased, shown: number, hidden: number }
type Controller = { joins: {Join}, switches: {Switch}, imageSwitches: {ImageSwitch}, eased: {Eased} }

local function isBlank(text: string): boolean
    return string.find(text, '%S') == nil
end

local function allSet(needs: {Property<string>}): boolean
    for _, property in ipairs(needs) do
        if isBlank(property.value) then return false end
    end
    return true
end

local function strings(vm: ViewModel, names: {string}): {Property<string>}?
    local found = {}
    for _, name in ipairs(names) do
        local property = vm:getString(name)
        if property == nil then return nil end
        table.insert(found, property)
    end
    return found
end

local function eased(self: Controller, output: Property<number>): Eased
    local entry = { output = output, target = output.value }
    table.insert(self.eased, entry)
    return entry
end

local function updateTargets(self: Controller)
    for _, join in ipairs(self.joins) do
        local wanted = if allSet(join.needs) then join.text else ''
        if join.output.value ~= wanted then join.output.value = wanted end
    end
    for _, switch in ipairs(self.switches) do
        switch.eased.target = if allSet(switch.needs) then switch.shown else switch.hidden
    end
    for _, switch in ipairs(self.imageSwitches) do
        local image = switch.image.value
        if image and image.width > 0 then
            switch.eased.target = if image.width > 1 then switch.shown else switch.hidden
        end
    end
end

local function settle(self: Controller, amount: number)
    for _, entry in ipairs(self.eased) do
        local current = entry.output.value
        local remaining = entry.target - current
        if remaining ~= 0 then
            if amount >= 1 or math.abs(remaining) < 0.01 then
                entry.output.value = entry.target
            else
                entry.output.value = current + remaining * amount
            end
        end
    end
end

local function init(self: Controller, context: Context): boolean
    local vm = context:viewModel()
    if vm == nil then return true end
    for _, entry in ipairs(JOINS) do
        local needs = strings(vm, entry.needs)
        local output = vm:getString(entry.output)
        if needs and output then
            table.insert(self.joins, { needs = needs, output = output, text = entry.text })
        end
    end
    for _, entry in ipairs(SWITCHES) do
        local needs = strings(vm, entry.needs)
        local output = vm:getNumber(entry.output)
        if needs and output then
            table.insert(self.switches, { needs = needs, eased = eased(self, output), shown = entry.shown, hidden = entry.hidden })
        end
    end
    for _, entry in ipairs(IMAGE_SWITCHES) do
        local image = vm:getImage(entry.image)
        local output = vm:getNumber(entry.output)
        if image and output then
            table.insert(self.imageSwitches, { image = image, eased = eased(self, output), shown = entry.shown, hidden = entry.hidden })
        end
    end
    updateTargets(self)
    settle(self, 1)
    return true
end

local function advance(self: Controller, seconds: number): boolean
    updateTargets(self)
    settle(self, 1 - math.exp(-seconds / SETTLE_TIME))
    return true
end

return function(): Node<Controller>
    return { joins = {}, switches = {}, imageSwitches = {}, eased = {}, init = init, advance = advance }
end
