-- The gap that follows a kicker or comes before a tag: two spaces beside a value, nothing
-- when the value is empty, so a pop without a kicker or a tag carries no stray space.

local GAP = '  '

type Gap = {}

local function convert(self: Gap, input: DataValueString): DataValueString
    local output: DataValueString = DataValue.string()
    local value = string.match(input.value, '^%s*(.-)%s*$') or ''
    output.value = if value == '' then '' else GAP
    return output
end

local function reverseConvert(self: Gap, input: DataValueString): DataValueString
    return input
end

return function(): Converter<Gap, DataValueString, DataValueString>
    return { convert = convert, reverseConvert = reverseConvert }
end
