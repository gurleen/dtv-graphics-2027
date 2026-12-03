-- Drives the computed parts of the v2 Bout Result lower third from its public view model
-- inputs.
--
-- Result: the gap between the result type (DEC) and its detail (8-5) shows only when
-- both are set, so a FORFEIT alone stays flush right.
--
-- Loser: the rank reads `#4 ` before the name only when a rank is set, and the gap before
-- the school only when both name and school are set.
--
-- A join's text may hold `%s`, which takes the first value it names.

local SETTLE_TIME = 0.07

-- Text that shows only when every value it names is not blank.
local JOINS = {
    { needs = { 'resultType', 'resultDetail' }, output = '_resultGap', text = ' ' },
    { needs = { 'loserRank' }, output = '_loserRankText', text = '#%s ' },
    { needs = { 'loserName', 'loserSchool' }, output = '_loserSchoolGap', text = '   ' },
}

-- Numbers that ease to `shown` when every value they name is not blank, else to `hidden`.
local SWITCHES: {{ needs: {string}, output: string, shown: number, hidden: number }} = {}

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
        local wanted = ''
        if allSet(join.needs) then
            wanted = if string.find(join.text, '%%s') then string.format(join.text, join.needs[1].value) else join.text
        end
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
