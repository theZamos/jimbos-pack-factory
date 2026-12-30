// The Lua file that goes into every texture mod. It hands the textures to Malverk when that's installed,
// applies them itself when it isn't, and adds what Malverk has no option for: blind colours, movement,
// the locked and undiscovered cards in the collection, the title logo, and what a pack changes besides art.
(function (root) {
  root.PM_RUNTIME = String.raw`-- Makes this mod's textures work with or without Malverk.
-- Made with Jimbo's Pack Factory
local mod, textures = SMODS.current_mod, {}

-- A pack's own translations. speak() puts in the texts for the game's language. The rest stay as they are.
local function translate(o)
    if not o.translations then return end
    local loc, texture = o.loc_txt, o.path ~= nil
    local main = texture and o.localization or loc.localization
    function o.speak()
        local new = o.translations[G.SETTINGS.real_language or ''] or o.translations[G.SETTINGS.language or ''] or {}
        local cards = main
        if main and new.localization then
            cards = {}
            for key, was in pairs(main) do
                local card = new.localization[key] or {}
                cards[key] = { name = card.name or was.name, text = card.text or was.text, badge = card.badge or was.badge }
            end
        end
        o.loc_txt = { name = new.name or loc.name, text = new.text or loc.text, localization = not texture and cards or nil }
        if texture then o.localization = cards end
    end
    o.speak()
    -- The game does this again when its language changes.
    local process = o.process_loc_text
    if process then
        function o.process_loc_text(self)
            self.speak()
            process(self)
        end
    end
end

-- Ways a hovering layer can move: size, tilt, how far to shift it, then how far down its shadow falls and the shadow's size.
-- A layer that stays at one height keeps its shadow at one distance. One that rises or lands changes it.
local MOVES = {
    still = function() return 0.07, 0, 0, 0, 0.1, 0.07 end,
    sway = function(t)
        return 0.07, 0.2 * math.sin(2 * t), 0, 0, 0.1, 0.07
    end,
    -- The shadow stays on the card and shrinks as the layer jumps away from it.
    bounce = function(t)
        local up = math.abs(math.sin(2.5 * t))
        return 0.07, 0, 0, -0.18 * up, 0.05, 0.07 - 0.07 * up
    end,
    spin = function(t)
        return 0.07, (1.5 * t) % (2 * math.pi), 0, 0, 0.1, 0.07
    end,
    -- Growing looks like coming closer, so the shadow falls further away.
    pulse = function(t)
        local size = 0.08 + 0.08 * math.sin(3 * t)
        return size, 0, 0, 0, 0.02 + size, size
    end,
    circle = function(t)
        local x, y = 0.09 * math.cos(2 * t), 0.09 * math.sin(2 * t)
        return 0.07, 0, x, y, y + 0.1, 0.07
    end,
}

local function mover(name)
    return function(card, size, tilt)
        local layer, t = card.children.floating_sprite, G.TIMERS.REAL
        if not layer then return end
        if name == 'hologram' then
            local was = card.hover_tilt
            card.hover_tilt = (was or 0) * 1.5
            layer:draw_shader('hologram', nil, card.ARGS.send_to_shader, nil, card.children.center, 2 * size, 2 * tilt)
            card.hover_tilt = was
            return
        end
        -- Anything else moves like the game's own layers.
        local x, y, shadow_y, shadow_size = 0, 0, 0.1 + 0.03 * math.sin(1.8 * t), size
        if MOVES[name] then size, tilt, x, y, shadow_y, shadow_size = MOVES[name](t) end
        layer:draw_shader('dissolve', 0, nil, nil, card.children.center, shadow_size, tilt, x, shadow_y, nil, 0.6)
        layer:draw_shader('dissolve', nil, nil, nil, card.children.center, size, tilt, x, y)
    end
end

local function sprite(atlas, pos)
    local was = G.STAGE_OBJECT_INTERRUPT
    G.STAGE_OBJECT_INTERRUPT = true
    local new = SMODS.create_sprite(0, 0, G.CARD_W, G.CARD_H, atlas, pos)
    G.STAGE_OBJECT_INTERRUPT = was
    return new
end

-- Locked and undiscovered cards. The game always draws these from its own sheets, so their sprites are
-- swapped as they are made. Shared by every mod made with Jimbo's Pack Factory.
if not SMODS.PackMakerLocked then
    local L = { art = {}, textures = {} }
    SMODS.PackMakerLocked = L

    local create = SMODS.create_sprite
    function SMODS.create_sprite(x, y, w, h, atlas, pos, ...)
        local new = pos and L.art[pos]
        if not new and L.art.Back and atlas == 'centers' and pos and pos.x == 4 and pos.y == 0 then new = L.art.Back end
        if new then return create(x, y, w, h, new.atlas, new.pos, ...) end
        return create(x, y, w, h, atlas, pos, ...)
    end

    for _, name in ipairs({ 'init', 'change_to' }) do
        local original = Back[name]
        Back[name] = function(self, ...)
            original(self, ...)
            if L.art.Back and not self.effect.center.unlocked then
                self.atlas = L.art.Back.atlas
                self.pos.x, self.pos.y = L.art.Back.pos.x, L.art.Back.pos.y
            end
        end
    end

    function L.show(t)
        for set, pos in pairs(t.locked_art or {}) do
            L.art[set == 'Back' and set or (set == 'Voucher' and G.v_locked or G.j_locked).pos] = { atlas = t.key, pos = pos }
        end
        for set, pos in pairs(t.undiscovered_art or {}) do
            local card = SMODS.UndiscoveredSprites[set]
            if pos.x then
                L.art[(set == 'Tag' and G.tag_undiscovered or set == 'Blind' and G.b_undiscovered or card).pos] = { atlas = t.key, pos = pos }
            end
            if pos.mark ~= nil then
                card.plain = card.plain or { no_overlay = card.no_overlay, overlay_sprite = card.overlay_sprite }
                card.no_overlay = true
                card.overlay_sprite = pos.mark and sprite(t.key, pos.mark) or nil
            end
        end
    end

    -- With Malverk: start over, then follow the packs the player picked.
    function L.refresh()
        local function clear()
            L.art = {}
            for _, card in pairs(SMODS.UndiscoveredSprites) do
                if card.plain then card.no_overlay, card.overlay_sprite = card.plain.no_overlay, card.plain.overlay_sprite end
            end
        end
        clear()
        for _, name in ipairs(Malverk.config.selected) do
            local pack, chosen = TexturePacks[name], Malverk.config.texture_configs[name] or {}
            if name == 'default' then clear() end
            for _, key in ipairs(pack and pack.textures or {}) do
                if chosen[key] and L.textures[key] then L.show(L.textures[key]) end
            end
        end
    end
end

-- The title logo. The game makes a new one with its own picture every time the main menu opens, so it's changed
-- right after that, and again when the player picks other packs. Shared by every mod, like the cards above.
if not SMODS.PackMakerLogo then
    local L = { textures = {} }
    SMODS.PackMakerLogo = L

    function L.show()
        local logo, atlas = G.SPLASH_LOGO, G.ASSET_ATLAS[L.key or '']
        if not logo then return end
        if atlas then
            logo.plain = logo.plain or logo.atlas
        elseif logo.plain then
            atlas, logo.plain = G.ASSET_ATLAS[logo.plain.name or ''] or logo.plain, nil
        else
            return
        end
        logo.atlas, logo.scale = atlas, { x = atlas.px, y = atlas.py }
        logo:set_sprite_pos({ x = 0, y = 0 })
    end

    local main_menu = Game.main_menu
    function Game:main_menu(...)
        main_menu(self, ...)
        L.show()
    end

    -- With Malverk: the highest pack with a logo wins.
    function L.refresh()
        L.key = nil
        for _, name in ipairs(Malverk.config.selected) do
            local pack, chosen = TexturePacks[name], Malverk.config.texture_configs[name] or {}
            if name == 'default' then L.key = nil end
            for _, key in ipairs(pack and pack.textures or {}) do
                if chosen[key] and L.textures[key] then L.key = key end
            end
        end
        L.show()
    end

    -- Malverk has no logos, so give it what it needs to list one in its menu.
    function L.add(t)
        AltTextures_Utils.default_atlas.Logo, AltTextures_Utils.loc_keys.Logo = 'balatro', 'pack_maker_logo'
        Malverk.keys.Logo = { 'title_logo' }
        function t.inject(self)
            G.P_CENTER_POOLS.Logo = {}
            AltTexture.inject(self)
            G.P_CENTER_POOLS.Logo = nil
        end
        function t.process_loc_text(self)
            AltTexture.process_loc_text(self)
            G.localization.misc.dictionary.pack_maker_logo = 'Title Logo'
        end
        t = AltTexture(t)
        L.textures[t.key] = t
        return t
    end
end

-- Malverk's menu lists how many cards of each type a pack changes, but shows a 0 for types where only the text or the
-- locked and undiscovered cards change. For packs made with Jimbo's Pack Factory, leave the zeros out and count
-- those changes on lines of their own. Shared by every mod, like the cards above.
if Malverk and not SMODS.PackMakerChanges then
    local L = { packs = {} }
    SMODS.PackMakerChanges = L

    local function line(...)
        local row = { n = G.UIT.R, nodes = {} }
        for i, part in ipairs({ { localize('b_change') .. ' ' }, ... }) do
            row.nodes[i] = { n = G.UIT.C, nodes = { { n = G.UIT.T, config = {
                text = part[1], scale = 0.28 * G.LANG.font.DESCSCALE, colour = part[2] or G.C.UI.TEXT_DARK,
            } } } }
        end
        return row
    end

    local function label(set)
        return { localize(AltTextures_Utils.loc_keys[set]), G.C.SECONDARY_SET[set] or G.C.IMPORTANT }
    end

    function L.lines(pack)
        local order, count, names, texts = {}, {}, 0, 0
        local hidden = { locked = {}, undiscovered = {} }
        local function words(new)
            if new.name then names = names + 1 end
            if new.text then texts = texts + 1 end
        end
        -- Like Malverk's own numbers, these count every version of a card.
        for _, key in ipairs(pack.textures) do
            local t = AltTextures[key]
            if not count[t.set] then order[#order + 1] = t.set end
            count[t.set] = (count[t.set] or 0) + #t.keys
            for _, new in pairs(t.localization or {}) do words(new) end
            for kind, sets in pairs(hidden) do
                for set in pairs(t[kind .. '_art'] or {}) do sets[set] = (sets[set] or 0) + 1 end
            end
        end
        for _, new in pairs(pack.loc_txt.localization or {}) do words(new) end

        local rows = {}
        local function add(n, ...)
            if n > 0 then rows[#rows + 1] = line({ n .. ' ' }, ...) end
        end
        for _, set in ipairs(order) do add(count[set], label(set)) end
        -- Colours that none of the types above use.
        add(names, { 'Names', G.C.PALE_GREEN })
        add(texts, { 'Descriptions', G.C.PALE_GREEN })
        -- Name the type when there is just one. Not all of them are cards, so together they are textures.
        for _, kind in ipairs({ 'locked', 'undiscovered' }) do
            local n, sets, word = 0, hidden[kind], kind == 'locked' and 'Locked ' or 'Undiscovered '
            for _, some in pairs(sets) do n = n + some end
            local set = next(sets)
            if set and not next(sets, set) then add(n, { word, G.C.ETERNAL }, label(set)) else add(n, { word .. 'Textures', G.C.ETERNAL }) end
        end
        return rows
    end

    -- Malverk's own list, somewhere in the hover box it made.
    local function find(node)
        local box = node.config and node.config.object
        local first = box and box.definition
        for _ = 1, 3 do first = first and first.nodes and first.nodes[1] end
        local text = first and first.config and first.config.text
        if type(text) == 'string' and text:find(localize('b_change') .. ' ', 1, true) == 1 then return node.config end
        for _, child in pairs(node.nodes or {}) do
            local found = type(child) == 'table' and find(child)
            if found then return found end
        end
    end

    local hover = Node.hover
    function Node:hover(...)
        local pack = self.params and L.packs[self.params.texture_pack or '']
        local list = pack and not self.children.h_popup and self.config.h_popup and find(self.config.h_popup)
        if list then
            list.object:remove()
            list.object = UIBox({
                definition = { n = G.UIT.ROOT, config = { colour = G.C.CLEAR, align = 'cm' }, nodes = L.lines(pack) },
                config = { offset = { x = 0, y = 0 } },
            })
        end
        return hover(self, ...)
    end
end

-- Some mods turn to another picture on their own sheet while you play, which would be an empty spot on a pack's
-- sheet. So a sprite with a pack's art keeps its own spot. Shared by every mod, like the cards above.
local function keep_spots()
    if SMODS.PackMakerSpots then return end
    local L = { sheets = {}, spots = setmetatable({}, { __mode = 'k' }) }
    SMODS.PackMakerSpots = L

    local original = Sprite.set_sprite_pos
    function Sprite:set_sprite_pos(pos, ...)
        if self.atlas and L.sheets[self.atlas.key or self.atlas.name or ''] and not L.spots[pos or ''] then
            local spot = self.pack_maker_spot or self.sprite_pos
            if L.spots[spot or ''] then pos = spot end
        end
        original(self, pos, ...)
        self.pack_maker_spot = L.spots[pos or ''] and pos or nil
    end
end

-- Cards from other mods. Their textures are left out when that mod isn't installed.
local absent = {}
local function here(t)
    if not t.needs then return true end
    if next(SMODS.find_mod(t.needs)) then
        keep_spots()
        return true
    end
    absent[mod.prefix .. '_' .. t.key] = true
end
local function present(p)
    for _, field in ipairs({ 'textures', 'toggle_textures' }) do
        local kept = {}
        for _, key in ipairs(p[field] or {}) do
            if not absent[key] then kept[#kept + 1] = key end
        end
        if p[field] then p[field] = kept end
    end
    return p
end

local SHEETS = { 'lc_atlas', 'hc_atlas', 'soul_atlas', 'lc_soul_atlas', 'hc_soul_atlas' }
local function text_of(card, key)
    local all = G.localization.descriptions[card.set]
    return all and all[key]
end

-- What a modded card was like before any pack changed it.
local function remember(card, key, new_text)
    if new_text and not text_of(card, key) then
        G.localization.descriptions[card.set] = G.localization.descriptions[card.set] or {}
        G.localization.descriptions[card.set][key] = { name = card.name or key, text = {} }
    end
    local was, text = card.plain, text_of(card, key)
    if not was then
        was = { atlas = card.atlas, pos = card.pos or { x = 0, y = 0 }, soul_pos = card.soul_pos, badge = card.set_card_type_badge }
        for _, name in ipairs(SHEETS) do was[name] = card[name] end
        card.plain = was
    end
    -- Text that isn't a pack's is the mod's own, also after changing the game's language.
    if text and not (was.shown and was.shown.name == text.name and was.shown.text == text.text) then
        was.text = { name = text.name, text = text.text }
    end
    return was, text
end

-- The exact spot of every modded card on this mod's sheet, and nothing left that points at the mod's own.
local function settle(t)
    local columns, hovering, n = math.floor(G.ASSET_ATLAS[t.key].image:getWidth() / G.ASSET_ATLAS[t.key].px), {}, -1
    local spots = SMODS.PackMakerSpots.spots
    local function spot(now)
        n = n + 1
        local x, y = n % columns, math.floor(n / columns)
        if not (now and now.x == x and now.y == y and not now.draw) then now = { x = x, y = y } end
        spots[now] = true
        return now
    end
    SMODS.PackMakerSpots.sheets[t.key] = true
    for _, key in ipairs(t.soul_keys or {}) do hovering[key] = true end
    for _, key in ipairs(t.keys) do
        local card = G.P_CENTERS[key]
        local mine = card and card.atlas == t.key
        local pos = spot(mine and card.pos)
        local layer = hovering[key] and spot(mine and card.soul_pos) or false
        if mine then
            card.pos, card.soul_pos = pos, layer
            for _, name in ipairs(SHEETS) do card[name] = nil end
        end
    end
end

-- Blind colours and movement only apply while the card really shows this mod's art.
local function finish()
    for _, t in ipairs(textures) do
        for key, colour in pairs(t.blind_colours or {}) do
            local blind = G.P_BLINDS[key]
            if blind and blind.boss_colour == colour then blind.boss_colour = blind.plain_colour or nil end
        end
    end
    for _, t in ipairs(textures) do
        if t.needs then settle(t) end
        for key, colour in pairs(t.blind_colours or {}) do
            local blind = G.P_BLINDS[key]
            if blind and blind.atlas == t.key then
                if blind.plain_colour == nil then blind.plain_colour = blind.boss_colour or false end
                blind.boss_colour = colour
            end
        end
        for key, name in pairs(t.hover_moves or {}) do
            local card = G.P_CENTERS[key]
            if card and card.atlas == t.key and card.soul_pos then
                card.soul_pos = { x = card.soul_pos.x, y = card.soul_pos.y, draw = mover(name) }
                if t.needs then SMODS.PackMakerSpots.spots[card.soul_pos] = true end
            end
        end
    end
end

if Malverk then
    -- Malverk never resets booster text or the blank card front, so put those back before it applies the chosen packs.
    local changed, modded = {}, {}
    local function restore()
        -- It doesn't know cards from other mods at all, so give it what it keeps for the game's own.
        for key, new_text in pairs(modded) do
            local card = G.P_CENTERS[key]
            if card then
                local was, text = remember(card, key, new_text)
                card.atlas, card.pos, card.soul_pos, card.set_card_type_badge = was.atlas, was.pos, was.soul_pos, was.badge
                for _, name in ipairs(SHEETS) do card[name] = was[name] end
                if text then text.name, text.text = was.text.name, was.text.text end
                card.default_atlas = was.atlas or G.ASSET_ATLAS[card.set] and card.set or 'centers'
                card.default_pos, card.default_soul = was.pos, was.soul_pos or '1'
                card.default_card_type_badge, card.default_loc_txt = was.badge or '1', was.text
            end
        end
        for key in pairs(changed) do
            local card = G.P_CENTERS[key]
            local text = card and card.set == 'Booster' and G.localization.descriptions.Other[key:sub(1, -3)]
            if text then
                card.plain_text = card.plain_text or { name = text.name, text = text.text }
                text.name, text.text = card.plain_text.name, card.plain_text.text
            elseif key == 'c_base' and card then
                card.plain = card.plain or { atlas = card.atlas, pos = card.pos }
                card.atlas, card.pos = card.plain.atlas, card.plain.pos
            end
        end
    end
    local update = Malverk.update_atlas
    function Malverk.update_atlas(...)
        restore()
        update(...)
        finish()
        for key in pairs(modded) do
            local card = G.P_CENTERS[key]
            local text = card and text_of(card, key)
            if text and card.plain.text and text.text ~= card.plain.text.text or text and card.plain.text and text.name ~= card.plain.text.name then
                card.plain.shown = { name = text.name, text = text.text }
            end
        end
        -- Cards already on screen got their sprites before their spots were settled.
        for _, shown in pairs(G.I.CARD) do
            local key = shown.config and shown.config.center_key
            local card = key and modded[key] ~= nil and G.P_CENTERS[key]
            if card and shown.set_sprites and not (shown.params or {}).texture_pack and SMODS.PackMakerSpots and SMODS.PackMakerSpots.sheets[card.atlas or ''] then
                shown:set_sprites(card)
            end
        end
        SMODS.PackMakerLocked.refresh()
        SMODS.PackMakerLogo.refresh()
    end
    return function(t)
        if t.set == 'Logo' then return translate(SMODS.PackMakerLogo.add(t)) end
        if not here(t) then return end
        for _, key in ipairs(t.keys) do
            changed[key] = true
            if t.needs then modded[key] = modded[key] or t.localization ~= nil end
        end
        if t.needs then
            -- A type of card that a mod added needs a name for the menu, and a list to look in.
            local set, utils = t.set, AltTextures_Utils
            if not utils.loc_keys[set] then
                utils.loc_keys[set], utils.default_atlas[set] = 'b_' .. set:lower() .. '_cards', 'centers'
            end
            function t.inject(self)
                local keys, pool = Malverk.keys[set], G.P_CENTER_POOLS[set]
                if not utils.selectors[set] then Malverk.keys[set] = keys or {} end
                G.P_CENTER_POOLS[set] = pool or {}
                AltTexture.inject(self)
                Malverk.keys[set], G.P_CENTER_POOLS[set] = keys, pool
            end
        end
        t = AltTexture(t)
        translate(t)
        textures[#textures + 1], SMODS.PackMakerLocked.textures[t.key] = t, t
    end, function(p)
        if #present(p).textures == 0 then return end
        for key in pairs(p.loc_txt.localization or {}) do
            changed[key] = true
            local card = G.P_CENTERS[key]
            if not card or card.original_mod then modded[key] = true end
        end
        p = TexturePack(p)
        translate(p)
        SMODS.PackMakerChanges.packs[p.key] = p
        return p
    end, Malverk.badges
end

-- Everything below is only used without Malverk.
local PLACES = { Tag = 'P_TAGS', Blind = 'P_BLINDS', Stake = 'P_STAKES', Seal = 'shared_seals', Sticker = 'shared_stickers' }
local SIZES = { Tag = { 34, 34 }, Blind = { 34, 34 }, Stake = { 29, 29 }, Logo = { 333, 216 } }
local packs, badges, by_key, seals = {}, {}, {}, {}
mod.config.textures = mod.config.textures or {}
local on = mod.config.textures

local function sheet(key, path, size, frames)
    SMODS.Atlas({
        key = key, prefix_config = { key = false }, path = path, px = size and size[1] or 71, py = size and size[2] or 95,
        frames = frames, atlas_table = frames and 'ANIMATION_ATLAS' or 'ASSET_ATLAS',
    })
end

local function texture(t)
    if not here(t) then return end
    t.key = 'alt_tex_' .. mod.prefix .. '_' .. t.key
    sheet(t.key, t.path, t.px and { t.px, t.py } or SIZES[t.set], t.frames)
    if t.stickers then sheet(t.key .. '_stickers', (t.path:gsub('%.png$', '_stickers.png'))) end
    if t.soul then sheet(t.key .. '_soul', t.soul) end
    translate(t)
    textures[#textures + 1], by_key[t.key] = t, t
end

local function pack(p)
    present(p)
    p.switch = 'pack_' .. p.key
    if on[p.switch] == nil then on[p.switch] = true end
    for _, key in ipairs(p.toggle_textures or {}) do
        if on['alt_tex_' .. key] == nil then on['alt_tex_' .. key] = false end
        p.choice = true
    end
    for i, key in ipairs(p.textures) do
        p.textures[i] = 'alt_tex_' .. key
        if on[p.textures[i]] == nil then on[p.textures[i]] = true end
    end
    packs[#packs + 1] = p
    translate(p)
end

local function words(card, set, key, new)
    if not new then return end
    if set == 'Booster' then set, key = 'Other', key:sub(1, -3) end
    local text = (G.localization.descriptions[set] or {})[key]
    if text then
        text.name = new.name or text.name
        text.text = new.text or text.text
    end
    if new.badge then card.set_card_type_badge = badges[new.badge] end
end

local function apply(t)
    if t.set == 'Logo' then
        SMODS.PackMakerLogo.key = t.key
        return
    end
    local atlas = (t.frames and G.ANIMATION_ATLAS or G.ASSET_ATLAS)[t.key]
    local columns, hovering, n = math.floor(atlas.image:getWidth() / atlas.px), {}, -1
    local function nth(i) return { x = i % columns, y = math.floor(i / columns) } end
    for _, key in ipairs(t.soul_keys or {}) do hovering[key] = true end
    for i, key in ipairs(t.keys) do
        n = n + 1
        local list = G[PLACES[t.set] or 'P_CENTERS']
        local item, pos, layer = list[key], not t.original_sheet and nth(n) or nil, nil
        if hovering[key] then
            n = n + 1
            layer = nth(n)
        end
        if item and (t.set == 'Seal' or t.set == 'Sticker') then
            seals[key] = seals[key] or item.sprite_pos
            list[key] = sprite(t.key, pos or seals[key])
            if G['shared_sticker_' .. key] then G['shared_sticker_' .. key] = sprite(t.key, pos or seals[key]) end
        elseif item then
            if t.needs then remember(item, key, t.localization) end
            item.plain = item.plain or { pos = item.pos, soul_pos = item.soul_pos }
            item.atlas = t.key
            item.pos = pos or item.plain.pos
            if list == G.P_CENTERS then item.soul_pos = layer or item.plain.soul_pos end
            if key == 'c_soul' and t.soul then G.shared_soul = sprite(t.key .. '_soul', { x = 0, y = 1 }) end
            if t.stickers then G.shared_stickers[key:sub(7)] = sprite(t.key .. '_stickers', nth(i - 1)) end
            words(item, t.set, key, t.localization and t.localization[t.set == 'Booster' and key:sub(1, -3) or key])
        end
    end
    SMODS.PackMakerLocked.show(t)
end

local main_menu = Game.main_menu
function Game:main_menu(...)
    for _, list in ipairs({ textures, packs }) do
        for _, o in ipairs(list) do
            if o.speak then o.speak() end
        end
    end
    for _, p in ipairs(packs) do
        for _, key in ipairs(p.textures) do
            if on[p.switch] and on[key] then apply(by_key[key]) end
        end
        for key, new in pairs(on[p.switch] and p.loc_txt.localization or {}) do
            local card = G.P_CENTERS[key]
            if card then words(card, card.set, key, new) end
        end
    end
    finish()
    init_localization()
    return main_menu(self, ...)
end

-- Players can turn each pack, and each texture in it, on or off under Mods, then this mod's Config tab.
mod.config_tab = function()
    local columns, count = {}, 0
    local function switch(label, key)
        if count % 8 == 0 then
            columns[#columns + 1] = { n = G.UIT.C, config = { align = 'tm', padding = 0.05 }, nodes = {} }
        end
        count = count + 1
        local rows = columns[#columns].nodes
        rows[#rows + 1] = { n = G.UIT.R, config = { align = 'cr' }, nodes = { create_toggle({
            label = label, ref_table = on, ref_value = key, w = 3,
            callback = function() SMODS.full_restart = 1 end,
        }) } }
    end
    for _, p in ipairs(packs) do
        switch('Use ' .. p.loc_txt.name:gsub('{.-}', ''), p.switch)
        if #p.textures > 1 or p.choice then
            for _, key in ipairs(p.textures) do switch(by_key[key].loc_txt.name, key) end
        end
    end
    return { n = G.UIT.ROOT, config = { align = 'cm', padding = 0.1, colour = G.C.CLEAR }, nodes = {
        { n = G.UIT.R, config = { align = 'cm' }, nodes = columns },
        { n = G.UIT.R, config = { align = 'cm', padding = 0.1 }, nodes = {
            { n = G.UIT.T, config = { text = 'The game restarts when you leave the Mods menu.', scale = 0.35, colour = G.C.UI.TEXT_LIGHT } },
        } },
    } }
end

return texture, pack, badges
`;
  if (typeof module !== 'undefined') module.exports = root.PM_RUNTIME;
})(typeof window !== 'undefined' ? window : globalThis);
