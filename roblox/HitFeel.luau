-- HitFeel: wind-up -> hit-stop -> screen shake -> knockback for Roblox, driven by the timing pixelfx exports
-- (tools/roblox.mjs writes `windup` and `hits` into each effect's module; tools/feel.mjs checks they don't feel laggy).
-- Put it in ReplicatedStorage. Visuals (freeze, shake, sprite) run on the client; knockback must run where the
-- target's physics is owned: the server for NPCs, the target player's own client for players.
--
-- Client (LocalScript), when *your* attack starts:
--   local HitFeel = require(ReplicatedStorage.HitFeel)
--   local fx = require(ReplicatedStorage.FX.ThunderCleave)
--   local track = animator:LoadAnimation(swingAnim)            -- your own wind-up/swing animation
--   HitFeel.attack(fx, {
--       tracks = { track },                                    -- frozen during the hit-stop
--       anchor = targetRoot,                                   -- where the hit sprite plays
--       onHit = function(hit) remote:FireServer(target, hit.push) end,  -- server applies knockback + damage
--   })
--   track:Play()   -- line the animation's contact frame up with fx.windup + fx.hits[1].t seconds
--
-- Server (Script), on that remote:
--   HitFeel.knockback(targetModel, attackerRoot.Position, push)

local RunService = game:GetService("RunService")
local Workspace = game:GetService("Workspace")

local HitFeel = {}

-- pixelfx numbers are in screen pixels of a 38 px tall character; these turn them into Roblox units.
HitFeel.SHAKE_STUDS_PER_PX = 0.12  -- camera offset per px of shake amp
HitFeel.SHAKE_DEG_PER_PX = 0.35    -- plus a little roll, so it reads on a third-person camera
HitFeel.PUSH_SPEED_PER_UNIT = 9    -- studs/s of knockback per unit of push (push 4 => 36 studs/s)
HitFeel.PUSH_LIFT = 0.35           -- fraction of the push thrown upward, so grounded targets don't just slide
HitFeel.MAX_FREEZE = 0.2           -- safety cap: past this a hit-stop starts to read as lag (same rule as tools/feel.mjs)

local Flipbook = nil
pcall(function() Flipbook = require(script.Parent:WaitForChild("SpriteFlipbook", 2)) end)

------------------------------------------------------------------------------------------------ hit-stop
-- Freezes the given AnimationTracks (and every pixelfx sprite) for `seconds`, then puts their speeds back.
-- Overlapping stops extend each other instead of stacking, so a fast combo can't lock the game.
local frozenUntil = 0
local frozenTracks: { [AnimationTrack]: number } = {}

function HitFeel.hitStop(seconds: number, tracks: { AnimationTrack }?)
	seconds = math.clamp(seconds, 0, HitFeel.MAX_FREEZE)
	if seconds <= 0 then return end
	for _, tr in tracks or {} do
		if frozenTracks[tr] == nil then
			frozenTracks[tr] = tr.Speed
			tr:AdjustSpeed(0)
		end
	end
	if Flipbook then Flipbook.setTimeScale(0) end
	local untilT = os.clock() + seconds
	if untilT <= frozenUntil then return end
	frozenUntil = untilT
	task.delay(seconds, function()
		if os.clock() + 1e-3 < frozenUntil then return end -- a later stop owns the release
		for tr, speed in frozenTracks do
			if tr.IsPlaying then tr:AdjustSpeed(speed) end
		end
		table.clear(frozenTracks)
		if Flipbook then Flipbook.setTimeScale(1) end
	end)
end

------------------------------------------------------------------------------------------------ screen shake
-- Throws the camera `amp` px (pixelfx units) for `seconds`, decaying, after the camera scripts have run.
local shakeId = 0
function HitFeel.shake(seconds: number, amp: number)
	if seconds <= 0 or amp <= 0 then return end
	shakeId += 1
	local name = "PixelfxShake" .. shakeId
	local t0 = os.clock()
	local seed = math.random() * 100
	RunService:BindToRenderStep(name, Enum.RenderPriority.Camera.Value + 1, function()
		local u = (os.clock() - t0) / seconds
		if u >= 1 then
			RunService:UnbindFromRenderStep(name)
			return
		end
		local k = (1 - u) ^ 2 * amp -- strong on contact, gone by the end
		local tt = (os.clock() - t0) * 38 + seed
		local ox = math.noise(tt, 0.3) * 2 * k * HitFeel.SHAKE_STUDS_PER_PX
		local oy = math.noise(0.7, tt) * 2 * k * HitFeel.SHAKE_STUDS_PER_PX
		local roll = math.rad(math.noise(tt, tt * 0.5) * 2 * k * HitFeel.SHAKE_DEG_PER_PX)
		local cam = Workspace.CurrentCamera
		cam.CFrame = cam.CFrame * CFrame.new(ox, oy, 0) * CFrame.Angles(0, 0, roll)
	end)
end

------------------------------------------------------------------------------------------------ knockback
-- Pushes a character (or any model with a PrimaryPart / HumanoidRootPart) away from `fromPos`.
-- push may be negative (pulled towards the attacker), as in pixelfx acts.
function HitFeel.knockback(target: Model, fromPos: Vector3, push: number)
	local root = (target:FindFirstChild("HumanoidRootPart") or target.PrimaryPart) :: BasePart?
	if not root or push == 0 then return end
	local flat = (root.Position - fromPos) * Vector3.new(1, 0, 1)
	local dir = if flat.Magnitude > 1e-3 then flat.Unit else root.CFrame.LookVector * -1
	local speed = push * HitFeel.PUSH_SPEED_PER_UNIT
	local v = dir * speed + Vector3.yAxis * math.abs(speed) * HitFeel.PUSH_LIFT
	root:ApplyImpulse(v * root.AssemblyMass)
end

------------------------------------------------------------------------------------------------ the whole beat
-- Runs an exported effect's timing from the start of the wind-up: at each hit, freeze, shake, play the hit sprite,
-- and call onHit (send it to the server for knockback and damage). Returns a function that cancels what's pending.
export type AttackOpts = {
	tracks: { AnimationTrack }?,
	anchor: Instance?,              -- BasePart or Attachment the sprite plays at
	spriteOptions: any?,            -- passed to SpriteFlipbook.play
	onHit: ((hit: any, index: number) -> ())?,
	shake: boolean?,                -- false: no camera shake (e.g. for other players' hits far away)
}
function HitFeel.attack(fx: any, opts: AttackOpts)
	local cancelled = false
	local windup = fx.windup or 0
	-- the sprite starts at effect t = 0, after the wind-up
	if Flipbook and opts.anchor and fx.image then
		task.delay(windup, function()
			if not cancelled then Flipbook.play(fx, opts.anchor, opts.spriteOptions) end
		end)
	end
	if not fx.bakedAct then -- a baked act already has the freeze in its frames
		local frozenSoFar = 0 -- the clock stops during each freeze, so later hits land that much later in real time
		for i, hit in fx.hits or {} do
			local at = windup + hit.t + frozenSoFar
			frozenSoFar += math.clamp(hit.freeze, 0, HitFeel.MAX_FREEZE)
			task.delay(at, function()
				if cancelled then return end
				HitFeel.hitStop(hit.freeze, opts.tracks)
				if opts.shake ~= false then HitFeel.shake(hit.shake, hit.amp) end
				if opts.onHit then opts.onHit(hit, i) end
			end)
		end
	end
	return function() cancelled = true end
end

return HitFeel
