-- Drives the computed parts of the v2 Wrestler lower third from its public view model
-- inputs.
--
-- Rank: `RANKED #` shows only beside a rank. An unranked wrestler shows the class year
-- alone, lowered to the middle of the panel.
--
-- Strip: the gap between the stat label and the stat line shows only when both are set,
-- and a blank stat line fades the label out with it, leaving the strip's glass empty.
--
-- Changes settle smoothly (exponential approach) rather than jumping, so an operator can
-- edit the graphic on air. The first frame takes every value directly.

local SETTLE_TIME = 0.07

-- Text that shows only when every value it names is not blank.
local JOINS = {
    { needs = { 'rank' }, output = '_rankLabel', text = 'RANKED #' },
    { needs = { 'statLabel', 'statLine' }, output = '_statGap', text = '    ' },
}

-- Numbers that ease to `shown` when every value they name is not blank, else to `hidden`.
local SWITCHES = {
    { needs = { 'rank' }, output = '_classYearY', shown = 68, hidden = 52 },
    { needs = { 'statLine' }, output = '_statOpacity', shown = 1, hidden = 0 },
}

type Join = { needs: {Property<string>}, output: Property<string>, text: string }
type Switch = { needs: {Property<string>}, output: Property<number>, shown: number, hidden: number }
type Controller = { joins: {Join}, switches: {Switch} }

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

local function update(self: Controller, amount: number)
    for _, join in ipairs(self.joins) do
        local wanted = if allSet(join.needs) then join.text else ''
        if join.output.value ~= wanted then join.output.value = wanted end
    end
    for _, switch in ipairs(self.switches) do
        local target = if allSet(switch.needs) then switch.shown else switch.hidden
        local current = switch.output.value
        local remaining = target - current
        if remaining ~= 0 then
            if amount >= 1 or math.abs(remaining) < 0.01 then
                switch.output.value = target
            else
                switch.output.value = current + remaining * amount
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
            table.insert(self.switches, { needs = needs, output = output, shown = entry.shown, hidden = entry.hidden })
        end
    end
    update(self, 1)
    return true
end

local function advance(self: Controller, seconds: number): boolean
    update(self, 1 - math.exp(-seconds / SETTLE_TIME))
    return true
end

return function(): Node<Controller>
    return { joins = {}, switches = {}, init = init, advance = advance }
end
