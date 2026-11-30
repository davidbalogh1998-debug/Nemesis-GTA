-- NEMESIS – nemesis-phone (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
--- RPC regisztrálása: a kliensből csak a felsorolt mezők jutnak tovább; a pozíciót a szerver olvassa ki
local function rpc(name, action, fields, noPos)
  B:RegisterRpc(name, function(src, d, reply)
    local data = {}
    for _, k in ipairs(fields) do if d[k] ~= nil and (type(d[k]) == 'string' or type(d[k]) == 'number' or type(d[k]) == 'boolean' or type(d[k]) == 'table') then data[k] = d[k] end end
    B:Action(src, action, data, reply, { nonce = type(d.nonce) == 'string' and d.nonce or nil, noPos = noPos })
  end)
end
rpc('phone.state', 'phone.state', {}, true)
rpc('phone.messages', 'phone.messages', { 'threadId' }, true)
rpc('phone.send', 'phone.send', { 'to', 'threadId', 'body' }, true)
