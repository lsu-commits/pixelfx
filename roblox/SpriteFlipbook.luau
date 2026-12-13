--!strict
-- SpriteFlipbook: plays a pixelfx sheet exported by tools/roblox.mjs on a BillboardGui in the 3D world (or any GuiObject).
-- Put it in ReplicatedStorage and use it from a LocalScript (visuals belong on the client).
--
--   local Flipbook = require(ReplicatedStorage.SpriteFlipbook)
--   local fx = require(ReplicatedStorage.FX.ThunderCleave)          -- the .luau that tools/roblox.mjs wrote
--   Flipbook.play(fx, targetRoot, { studsPerPixel = 0.08 })          -- plays once at targetRoot, cleans itself up
--
-- Hit-stop: SpriteFlipbook.setTimeScale(0) freezes every playing sheet; HitFeel does that for you on a hit.

local RunService = game:GetService("RunService")

local Flipbook = {}

type Spec = {
	image: string, frameSize: Vector2, columns: number, frames: number, fps: number, loop: boolean,
	pivot: Vector2, bakedAct: boolean?,
}
type Options = { studsPerPixel: number?, offset: Vector3?, alwaysOnTop: boolean?, lightInfluence: number?, parent: Instance? }

local timeScale = 1
local playing: { [any]: boolean } = {}

function Flipbook.setTimeScale(s: number)
	timeScale = s
end

local function setFrame(label: ImageLabel, spec: Spec, i: number)
	local col = i % spec.columns
	local row = i // spec.columns
	label.ImageRectOffset = Vector2.new(col * spec.frameSize.X, row * spec.frameSize.Y)
end

-- Plays `spec` anchored at `adornee` (a BasePart or Attachment). Returns a handle with :Stop().
function Flipbook.play(spec: Spec, adornee: Instance, opts: Options?)
	local o = opts or {}
	local spp = o.studsPerPixel or 0.08 -- 0.08 studs per pixel: the 38 px stock character is about 3 studs tall
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromScale(spec.frameSize.X * spp, spec.frameSize.Y * spp) -- scale in studs
	-- put the effect's pivot (its feet / point of impact) on the adornee instead of the frame's centre
	gui.SizeOffset = Vector2.new(0.5 - spec.pivot.X / spec.frameSize.X, spec.pivot.Y / spec.frameSize.Y - 0.5)
	gui.StudsOffsetWorldSpace = o.offset or Vector3.zero
	gui.AlwaysOnTop = o.alwaysOnTop == true
	gui.LightInfluence = o.lightInfluence or 0 -- the art carries its own light
	gui.Adornee = adornee
	gui.Parent = o.parent or adornee

	local label = Instance.new("ImageLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Image = spec.image
	label.ImageRectSize = spec.frameSize
	label.ResampleMode = Enum.ResamplerMode.Pixelated -- keep the pixels crisp
	label.Parent = gui
	setFrame(label, spec, 0)

	local handle = {}
	local t = 0
	local conn: RBXScriptConnection
	function handle.Stop()
		playing[handle] = nil
		if conn then conn:Disconnect() end
		gui:Destroy()
	end
	playing[handle] = true
	conn = RunService.RenderStepped:Connect(function(dt)
		t += dt * timeScale
		local i = math.floor(t * spec.fps)
		if i >= spec.frames then
			if spec.loop then
				i = i % spec.frames
			else
				handle.Stop()
				return
			end
		end
		setFrame(label, spec, i)
	end)
	return handle
end

return Flipbook
