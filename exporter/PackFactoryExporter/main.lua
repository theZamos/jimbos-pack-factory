-- Pack Factory Exporter
-- Saves the cards of a mod (names, descriptions and art) to one file that Jimbo's Pack Factory can open.
-- It only reads from the game. Nothing in the game or in other mods is changed.
local mod = SMODS.current_mod
local FOLDER = 'PackFactory'
local PER_PAGE = 14

-- ---- Writing JSON --------------------------------------------------------
-- A list is any table made with list(). Everything else is written as an object, with its keys in order.
local LIST = {}
local function list(t) return setmetatable(t or {}, LIST) end
local ESCAPES = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t' }
local function json(v)
    local kind = type(v)
    if kind == 'number' then
        return v == v and math.abs(v) < 1e15 and (v % 1 == 0 and ('%d'):format(v) or (('%.6f'):format(v):gsub('0+$', ''))) or '0'
    elseif kind == 'boolean' then
        return tostring(v)
    elseif kind == 'table' then
        local out = {}
        if getmetatable(v) == LIST then
            for i = 1, #v do out[i] = json(v[i]) end
            return '[' .. table.concat(out, ',') .. ']'
        end
        local keys = {}
        for k in pairs(v) do keys[#keys + 1] = k end
        table.sort(keys)
        for i, k in ipairs(keys) do out[i] = json(k) .. ':' .. json(v[k]) end
        return '{' .. table.concat(out, ',') .. '}'
    end
    return '"' .. tostring(v):gsub('[%c"\\]', function(c) return ESCAPES[c] or ('\\u%04x'):format(c:byte()) end) .. '"'
end

-- ---- Reading the game ----------------------------------------------------
-- A mod can do anything in its own functions, so a card that causes an error is skipped instead of crashing the game.
local function try(f, ...)
    local ok, result = pcall(f, ...)
    if ok then return result end
end

local function hex(colour)
    if type(colour) ~= 'table' or type(colour[1]) ~= 'number' then return nil end
    local function part(n) return math.floor(math.max(0, math.min(1, n or 0)) * 255 + 0.5) end
    return ('%02X%02X%02X'):format(part(colour[1]), part(colour[2]), part(colour[3]))
end

local function word(key)
    local text = try(localize, key)
    return type(text) == 'string' and text ~= 'ERROR' and text or nil
end

local function add_all(rows, from)
    for _, row in ipairs(from) do
        if type(row) == 'table' then add_all(rows, row) elseif row ~= nil then rows[#rows + 1] = tostring(row) end
    end
    return rows
end

-- Everything that can be exported, in the order of the Collection. "atlas" is what a card without its own uses.
local KINDS = {
    { set = 'Back', from = 'P_CENTERS', label = 'b_decks', atlas = 'centers' },
    { set = 'Joker', from = 'P_CENTERS', label = 'b_jokers' },
    { set = 'Consumable', from = 'P_CENTERS' },
    { set = 'Voucher', from = 'P_CENTERS', label = 'b_vouchers' },
    { set = 'Booster', from = 'P_CENTERS', label = 'b_booster_packs' },
    { set = 'Enhanced', from = 'P_CENTERS', label = 'b_enhanced_cards', atlas = 'centers' },
    { set = 'Seal', from = 'P_SEALS', label = 'b_seals', atlas = 'centers' },
    { set = 'Tag', from = 'P_TAGS', label = 'b_tags', atlas = 'tags' },
    { set = 'Blind', from = 'P_BLINDS', label = 'b_blinds', atlas = 'blind_chips' },
    { set = 'Stake', from = 'P_STAKES', label = 'b_stakes', atlas = 'chips' },
}
local SECTION = {}
for i, kind in ipairs(KINDS) do SECTION[kind.set] = i end

local function section(card, from)
    local kind = KINDS[SECTION[card.set] or card.consumeable and SECTION.Consumable or 0]
    return kind and kind.from == from and kind or nil
end

-- The mod that made a card. Base game cards that a mod only changed don't have one.
local function maker(card)
    local owner = type(card) == 'table' and (card.original_mod or not card.taken_ownership and card.mod)
    return type(owner) == 'table' and owner.id or nil
end

-- A mod's name, without the colour codes some have in it.
local function title(owner)
    return (tostring(owner.display_name or owner.name or owner.id):gsub('{.-}', ''))
end

local function shown(card)
    local hidden = card.no_collection
    if type(hidden) == 'function' then hidden = try(hidden, card) end
    return not (hidden or card.omit)
end

-- Calls f(card, kind) for every card in the Collection that a mod added, in the Collection's order.
local function each_card(f)
    for _, from in ipairs({ 'P_CENTERS', 'P_SEALS', 'P_TAGS', 'P_BLINDS', 'P_STAKES' }) do
        local all = {}
        for key, card in pairs(G[from] or {}) do
            if maker(card) and shown(card) and section(card, from) then all[#all + 1] = { key, card } end
        end
        local function order(card) return type(card.order) == 'number' and card.order or 1e9 end
        table.sort(all, function(a, b)
            local x, y = order(a[2]), order(b[2])
            if x ~= y then return x < y end
            return tostring(a[1]) < tostring(b[1])
        end)
        for _, one in ipairs(all) do f(one[2], section(one[2], from), one[1]) end
    end
end

-- A card as its mod made it, also while a texture pack is changing how it looks.
local function plain(card)
    local own = card.plain or {}
    if own.pos then
        -- Remembered by a pack from Jimbo's Pack Factory.
    elseif card.default_atlas then
        own = { atlas = card.default_atlas, pos = card.default_pos, soul_pos = card.default_soul ~= '1' and card.default_soul or nil }
    else
        own = card
    end
    -- Colourblind and high contrast versions replace a card's sheet, so read the one that's in use.
    local contrast = G.SETTINGS.colourblind_option and 'hc_' or 'lc_'
    local atlas = own[contrast .. 'atlas'] or own.atlas
    local soul_atlas = own[contrast .. 'soul_atlas'] or own.soul_atlas
    return {
        atlas = atlas, pos = own.pos or { x = 0, y = 0 }, soul_pos = own.soul_pos,
        soul_atlas = soul_atlas or atlas, has_soul = soul_atlas and true or false,
    }
end

local function sheet_of(name, set)
    if type(name) == 'table' then name = name.key or name.name end
    return name and (G.ASSET_ATLAS[name] or G.ANIMATION_ATLAS[name]) or G.ASSET_ATLAS[set] or nil
end

local function words(card, set, key)
    local all = G.localization.descriptions
    if set == 'Seal' then return all.Other[key:lower() .. '_seal'] end
    if set == 'Booster' then
        return all.Other[key] or all.Other[key:gsub('_%d+$', '')] or all.Booster and all.Booster[key]
    end
    return card.plain and card.plain.text or card.default_loc_txt or all[set] and all[set][key]
end

-- The numbers the game fills in, the way the Collection shows them.
local function values(card, set)
    if set == 'Blind' then
        local result = type(card.collection_loc_vars) == 'function' and try(card.collection_loc_vars, card)
            or type(card.loc_vars) == 'function' and try(card.loc_vars, card)
        return type(result) == 'table' and result or { vars = card.vars }
    end
    if type(card.loc_vars) ~= 'function' then return {} end
    local fake = type(card.create_fake_card) == 'function' and try(card.create_fake_card, card)
        or { ability = copy_table(card.config or {}), config = copy_table(card.config or {}), fake_card = true }
    local result = try(card.loc_vars, card, {}, fake)
    if type(result) ~= 'table' and card.set ~= 'Tag' and card.set ~= 'Seal' and card.set ~= 'Stake' then
        -- Some mods only expect real cards, so make one the way the Collection does.
        local real = try(Card, 0, 0, G.CARD_W, G.CARD_H, G.P_CARDS.empty, card)
        if real then
            result = try(card.loc_vars, card, {}, real)
            try(real.remove, real)
        end
    end
    return type(result) == 'table' and result or {}
end

-- A name for cards whose mod doesn't give them one: j_mod_some_joker becomes Some Joker.
local function from_key(card, key)
    local prefix = '_' .. tostring((card.original_mod or card.mod).prefix or '') .. '_'
    local at = key:find(prefix, 1, true)
    local name = (at and key:sub(at + #prefix) or key):gsub('_', ' ')
    return (name:gsub('^%l', string.upper):gsub(' %l', string.upper))
end

local function details(card, set, key, colours)
    local result = values(card, set)
    local text = words(card, set, key) or {}
    -- Some cards show another entry's text, such as one side of a cassette. A pack can't change that text.
    local other = (result.key and result.key ~= key or result.set and result.set ~= set)
        and (G.localization.descriptions[result.set or set] or {})[result.key or key]
    if type(other) == 'table' then text = { name = text.name or other.name, text = other.text } end
    local name = type(text.name) == 'table' and table.concat(add_all({}, text.name), ' ') or text.name
    local out = {
        key = key, name = tostring(name or card.name or from_key(card, key)),
        text = add_all(list(), type(text.text) == 'table' and text.text or { text.text }), vars = list(), cols = list(),
        fixed = type(other) == 'table' and true or nil,
    }
    local vars = type(result.vars) == 'table' and result.vars or {}
    local hand = set == 'Planet' and #vars == 0 and type(card.config) == 'table' and G.GAME.hands[card.config.hand_type or '']
    if hand then
        -- The game fills in planets that don't do it themselves.
        vars = { hand.level, try(localize, card.config.hand_type, 'poker_hands'), hand.l_mult, hand.l_chips, colours = { G.C.UI.TEXT_DARK } }
    end
    local last = 0
    for i in pairs(vars) do if type(i) == 'number' and i > last and i < 100 then last = i end end
    for i = 1, last do
        local v = vars[i]
        out.vars[i] = type(v) == 'number' and json(v) or (type(v) == 'string' or type(v) == 'boolean') and tostring(v) or ''
    end
    for i, c in ipairs(type(vars.colours) == 'table' and vars.colours or {}) do out.cols[i] = hex(c) or 'FFFFFF' end

    if set == 'Joker' then
        local rarity = card.rarity
        out.badge = word(({ 'k_common', 'k_uncommon', 'k_rare', 'k_legendary' })[rarity] or 'k_' .. tostring(rarity):lower())
        out.badgeColour = hex(G.C.RARITY[rarity])
    elseif card.consumeable then
        out.badge = word('k_' .. set:lower())
        out.badgeColour = hex(G.C.SECONDARY_SET[set])
    elseif set == 'Blind' then
        out.colour = hex(card.boss_colour)
    end
    -- Colours a mod added get their value written down, because the site only knows the game's own.
    for _, row in ipairs(out.text) do
        for code in row:gmatch('{([^{}]*)}') do
            for c in code:gmatch(':([%a_][%w_]*)') do
                local none = {}
                local colour = not colours[c] and loc_colour(c, none)
                if colour and colour ~= none then colours[c] = hex(colour) end
            end
        end
    end
    return out
end

-- ---- Drawing the sheets --------------------------------------------------
-- Always at 2x. With 1x textures turned on in the game's settings, every pixel is doubled.
local function draw(cells, columns, rows, w, h)
    local canvas = love.graphics.newCanvas(columns * w * 2, rows * h * 2, { dpiscale = 1 })
    love.graphics.push('all')
    love.graphics.reset()
    love.graphics.setCanvas(canvas)
    love.graphics.clear(0, 0, 0, 0)
    love.graphics.setBlendMode('replace', 'premultiplied')
    local ok, problem = pcall(function()
        for i, cell in pairs(cells) do
            local image = cell.atlas.image
            local min, mag = image:getFilter()
            image:setFilter('nearest', 'nearest')
            local quad = love.graphics.newQuad(cell.x * w, cell.y * h, w, h, image:getDimensions())
            love.graphics.draw(image, quad, ((i - 1) % columns) * w * 2, math.floor((i - 1) / columns) * h * 2, 0, 2, 2)
            image:setFilter(min, mag)
        end
    end)
    love.graphics.pop()
    if not ok then error(problem) end
    return love.data.encode('string', 'base64', canvas:newImageData():encode('png'):getString())
end

local function export(id)
    local owner, groups, colours, skipped = SMODS.Mods[id], list(), {}, list()
    local by_size = {}
    each_card(function(card, kind, key)
        if maker(card) ~= id then return end
        local set = card.set
        local function skip(why) skipped[#skipped + 1] = { key = key, set = set, why = why } end
        local look = plain(card)
        local atlas = sheet_of(look.atlas, kind.atlas or set)
        if not atlas or not atlas.image then return skip('No picture') end
        local info = try(details, card, set, key, colours)
        if not info then return skip('The mod gave an error') end

        -- Cards of an unusual size get a sheet of their own.
        local w, h = atlas.px, atlas.py
        local name = set .. ' ' .. w .. 'x' .. h
        local group = by_size[name]
        if not group then
            local label = kind.label or 'b_' .. set:lower() .. '_cards'
            group = {
                set = set, label = word(label) or word('k_' .. set:lower()) or set, w = w, h = h,
                colour = hex(G.C.SECONDARY_SET[set]), consumable = card.consumeable and true or nil,
                frames = set == 'Blind' and 1 or nil, order = SECTION[set] or SECTION.Consumable, cards = list(), cells = {}, n = 0,
            }
            by_size[name], groups[#groups + 1] = group, group
        end
        if set == 'Blind' then group.frames = math.max(group.frames, atlas.frames or 1) end
        local x, y = look.pos.x or 0, look.pos.y or 0
        group.n = group.n + 1
        info.at, group.cells[group.n] = group.n - 1, { atlas = atlas, x = x, y = y }
        local soul = type(look.soul_pos) == 'table' and look.soul_pos.x and look.soul_pos.y and look.soul_pos
            or look.has_soul and { x = 0, y = 0 }
        local soul_atlas = soul and sheet_of(look.soul_atlas, kind.atlas or set)
        if soul_atlas and soul_atlas.image and soul_atlas.px == w and soul_atlas.py == h then
            group.n = group.n + 1
            info.soul, group.cells[group.n] = group.n - 1, { atlas = soul_atlas, x = soul.x, y = soul.y }
        end
        -- Some cards only show part of their picture, or are drawn smaller.
        local part, size = card.pixel_size, card.display_size
        if type(part) == 'table' then info.shown = { w = part.w or w, h = part.h or h } end
        if type(size) == 'table' then info.size = { w = size.w or w, h = size.h or h } end
        group.cards[#group.cards + 1] = info
    end)

    for _, group in ipairs(groups) do
        local cells = group.cells
        if group.frames then
            -- Animated: one row for each, with its frames side by side.
            group.columns, group.rows, cells = group.frames, group.n, {}
            for i, first in ipairs(group.cells) do
                for f = 0, group.frames - 1 do
                    cells[(i - 1) * group.frames + f + 1] = { atlas = first.atlas, x = f % (first.atlas.frames or 1), y = first.y }
                end
            end
        else
            group.columns = math.max(math.min(10, group.n), math.ceil(group.n / 40))
            group.rows = math.ceil(group.n / group.columns)
        end
        group.sheet = draw(cells, group.columns, group.rows, group.w, group.h)
        group.cells, group.n = nil, nil
    end
    table.sort(groups, function(a, b)
        if a.order ~= b.order then return a.order < b.order end
        if a.label ~= b.label then return a.label < b.label end
        return a.w * a.h < b.w * b.h
    end)
    for _, group in ipairs(groups) do group.order = nil end
    -- Things that are not single pictures, so there is nothing to export yet.
    for set, all in pairs({ Sticker = SMODS.Stickers, Edition = G.P_CENTER_POOLS.Edition, Suit = SMODS.Suits, Rank = SMODS.Ranks }) do
        for _, thing in pairs(all or {}) do
            if maker(thing) == id then skipped[#skipped + 1] = { key = tostring(thing.key), set = set, why = 'Not supported yet' } end
        end
    end
    table.sort(skipped, function(a, b) return a.set .. a.key < b.set .. b.key end)

    local authors = owner.author
    return json({
        format = 'pack-factory-cards', version = 1, exporter = tostring(mod.version),
        mod = {
            id = id, name = title(owner), version = tostring(owner.version or ''),
            author = add_all(list(), type(authors) == 'table' and authors or { authors }),
        },
        colours = colours, types = groups, skipped = skipped,
    })
end

-- ---- The menu ------------------------------------------------------------
local page = 1

local function mods_with_cards()
    local count, all = {}, {}
    each_card(function(card)
        local id = maker(card)
        if SMODS.Mods[id] then count[id] = (count[id] or 0) + 1 end
    end)
    for id, n in pairs(count) do
        all[#all + 1] = { id = id, n = n, name = title(SMODS.Mods[id]) }
    end
    table.sort(all, function(a, b) return a.name:lower() < b.name:lower() end)
    return all
end

function G.FUNCS.pack_factory_export(e)
    local button = e.config.ref_table
    local ok, result = pcall(function()
        local data = export(button.id)
        local file = FOLDER .. '/' .. button.id:gsub('[^%w_%-]', '_') .. ' cards.json'
        assert(love.filesystem.createDirectory(FOLDER))
        assert(love.filesystem.write(file, data))
    end)
    if not ok then sendErrorMessage(tostring(result), 'PackFactoryExporter') end
    button.label.text = ok and 'Saved!' or 'Something went wrong'
    if ok then love.system.openURL('file://' .. love.filesystem.getSaveDirectory() .. '/' .. FOLDER) end
end

function G.FUNCS.pack_factory_page()
    page = page + 1
    G.FUNCS['openModUI_' .. mod.id]()
end

local function text(line, scale)
    return { n = G.UIT.R, config = { align = 'cm', padding = 0.03 }, nodes = {
        { n = G.UIT.T, config = { text = line, scale = scale, colour = G.C.UI.TEXT_LIGHT, shadow = true } },
    } }
end

mod.config_tab = function()
    local all = mods_with_cards()
    local pages = math.max(1, math.ceil(#all / PER_PAGE))
    if page > pages then page = 1 end
    local columns = { { n = G.UIT.C, config = { align = 'tm', padding = 0.05 }, nodes = {} }, { n = G.UIT.C, config = { align = 'tm', padding = 0.05 }, nodes = {} } }
    for i = 1, PER_PAGE do
        local one = all[(page - 1) * PER_PAGE + i]
        if one then
            one.label = { text = one.name .. ': ' .. one.n .. (one.n == 1 and ' card' or ' cards') }
            local nodes = columns[(i - 1) % 2 + 1].nodes
            nodes[#nodes + 1] = UIBox_button({
                button = 'pack_factory_export', dynamic_label = one.label, label = {}, ref_table = one,
                colour = G.C.BLUE, minw = 5, minh = 0.6, scale = 0.35,
            })
        end
    end
    local rows
    if #all == 0 then
        rows = { text('None of your mods add cards to the Collection.', 0.4) }
    else
        rows = {
            text('Export cards', 0.5),
            text('Choose a mod. Then drop the file on jimbospackfactory.com', 0.35),
            { n = G.UIT.R, config = { align = 'cm' }, nodes = columns },
        }
        if pages > 1 then
            rows[#rows + 1] = UIBox_button({
                button = 'pack_factory_page', label = { 'More mods (' .. page .. '/' .. pages .. ')' },
                colour = G.C.RED, minw = 3, minh = 0.6, scale = 0.35,
            })
        end
    end
    return { n = G.UIT.ROOT, config = { align = 'cm', padding = 0.1, colour = G.C.CLEAR }, nodes = rows }
end
