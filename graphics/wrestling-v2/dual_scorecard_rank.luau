-- Turns a wrestler's rank (`9`, or `#9`) into the run printed before the surname,
-- `#9` and its gap, or nothing when the wrestler is unranked, so an unranked name
-- starts where a ranked one would have its rank.

local GAP = '  '

type Rank = {}

local function convert(self: Rank, input: DataValueString): DataValueString
    local output: DataValueString = DataValue.string()
    local rank = string.match(input.value, '^%s*#?%s*(.-)%s*$') or ''
    output.value = if rank == '' then '' else '#' .. rank .. GAP
    return output
end

local function reverseConvert(self: Rank, input: DataValueString): DataValueString
    return input
end

return function(): Converter<Rank, DataValueString, DataValueString>
    return { convert = convert, reverseConvert = reverseConvert }
end
