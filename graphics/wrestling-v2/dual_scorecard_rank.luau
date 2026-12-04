-- Turns a wrestler's rank (`9`, or `#9`) into `#9` for the rank column beside the
-- surname, or nothing when the wrestler is unranked.

type Rank = {}

local function convert(self: Rank, input: DataValueString): DataValueString
    local output: DataValueString = DataValue.string()
    local rank = string.match(input.value, '^%s*#?%s*(.-)%s*$') or ''
    output.value = if rank == '' then '' else '#' .. rank
    return output
end

local function reverseConvert(self: Rank, input: DataValueString): DataValueString
    return input
end

return function(): Converter<Rank, DataValueString, DataValueString>
    return { convert = convert, reverseConvert = reverseConvert }
end
