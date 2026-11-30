-- NEMESIS – tiszta Lua 5.4 SHA-256 és HMAC-SHA256 (a FiveM szerveroldali Lua-futtatókörnyezete nem ad kriptográfiai függvényt).
-- Csak a szerveren fut (server_script); a titok soha nem kerül a kliensre.
local K = {
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,
  0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,
  0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,
  0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2 }
local M = 0xffffffff
local function ror(x, n) return ((x >> n) | (x << (32 - n))) & M end

local function digest(msg)
  local h0,h1,h2,h3,h4,h5,h6,h7 = 0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  local ml = #msg * 8
  msg = msg .. '\128' .. string.rep('\0', (55 - #msg) % 64) .. string.pack('>I8', ml)
  local w = {}
  for chunk = 1, #msg, 64 do
    for i = 0, 15 do w[i] = string.unpack('>I4', msg, chunk + i * 4) end
    for i = 16, 63 do
      local s0 = ror(w[i-15], 7) ~ ror(w[i-15], 18) ~ (w[i-15] >> 3)
      local s1 = ror(w[i-2], 17) ~ ror(w[i-2], 19) ~ (w[i-2] >> 10)
      w[i] = (w[i-16] + s0 + w[i-7] + s1) & M
    end
    local a,b,c,d,e,f,g,h = h0,h1,h2,h3,h4,h5,h6,h7
    for i = 0, 63 do
      local S1 = ror(e, 6) ~ ror(e, 11) ~ ror(e, 25)
      local ch = (e & f) ~ ((~e) & g)
      local t1 = (h + S1 + ch + K[i+1] + w[i]) & M
      local S0 = ror(a, 2) ~ ror(a, 13) ~ ror(a, 22)
      local mj = (a & b) ~ (a & c) ~ (b & c)
      local t2 = (S0 + mj) & M
      h, g, f, e, d, c, b, a = g, f, e, (d + t1) & M, c, b, a, (t1 + t2) & M
    end
    h0,h1,h2,h3 = (h0+a)&M,(h1+b)&M,(h2+c)&M,(h3+d)&M
    h4,h5,h6,h7 = (h4+e)&M,(h5+f)&M,(h6+g)&M,(h7+h)&M
  end
  return string.pack('>I4I4I4I4I4I4I4I4', h0,h1,h2,h3,h4,h5,h6,h7)
end
local function hex(s) return (s:gsub('.', function(c) return string.format('%02x', c:byte()) end)) end

NemesisCrypto = {}
function NemesisCrypto.sha256hex(s) return hex(digest(s)) end
function NemesisCrypto.hmacHex(key, msg)
  if #key > 64 then key = digest(key) end
  key = key .. string.rep('\0', 64 - #key)
  local ipad = key:gsub('.', function(c) return string.char(c:byte() ~ 0x36) end)
  local opad = key:gsub('.', function(c) return string.char(c:byte() ~ 0x5c) end)
  return hex(digest(opad .. digest(ipad .. msg)))
end
