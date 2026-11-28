import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
const compiled = (file) => new URL('../dist/' + file, import.meta.url).href
const { UpdateActions } = await import(compiled('actions.js'))
const { UpdateFeedbacks } = await import(compiled('feedbacks.js'))
const { UpdatePresets } = await import(compiled('presets.js'))
const { createInitialState } = await import(compiled('state.js'))
const { decodePacket, encodeMessage } = await import(compiled('osc/codec.js'))
const { dispatchOscMessage } = await import(compiled('osc/dispatcher.js'))

const read = (path) => readFile(new URL('../' + path, import.meta.url))
let actions, feedbacks, presets, sections
const packets = []
const instance = {
	state: createInitialState(),
	setActionDefinitions: (value) => {
		actions = value
	},
	setFeedbackDefinitions: (value) => {
		feedbacks = value
	},
	setPresetDefinitions: (groups, value) => {
		sections = groups
		presets = value
	},
	sendToApp: (segments, args = []) => packets.push(encodeMessage('/cuecapture/17/' + segments.join('/'), args)),
}
UpdateActions(instance)
UpdateFeedbacks(instance)
UpdatePresets(instance)
const pages = []
const manifest = JSON.parse(await read('companion/manifest.json'))
const { version } = JSON.parse(await read('package.json'))
const unwrap = (options) => Object.fromEntries(Object.entries(options).map(([key, wrapped]) => [key, wrapped.value]))
const nativeIds = new Set(sections.find((s) => s.id === 'stream-deck-plus').definitions.flatMap((g) => g.presets))
const layout = JSON.parse(await read('assets/stream-deck-plus/pages.json'))
for (const number of [1, 2]) {
	const page = JSON.parse(gunzipSync(await read('examples/stream-deck-plus/Page-' + number + '.companionconfig')))
	const [[connectionId, connection]] = Object.entries(page.instances)
	assert.equal(connection.moduleId, manifest.id)
	assert.equal(connection.moduleVersionId, version)
	assert.equal(connection.enabled, false)
	assert.equal(page.oldPageNumber, number)
	pages.push(page.page.controls)
	for (const [r, row] of Object.entries(page.page.controls)) {
		assert.equal(Object.keys(row).length, layout[number - 1].rows[r].filter(Boolean).length)
		for (const [c, b] of Object.entries(row)) {
			const source = layout[number - 1].rows[r][c]
			const native = presets['sdplus_' + source.id.replaceAll('-', '_')]
			assert.equal(
				b.style.png64,
				(await read('assets/stream-deck-plus/png/' + source.icon + '.png')).toString('base64'),
			)
			for (const [stepIndex, step] of Object.entries(b.steps)) {
				for (const [set, entities] of Object.entries(step.action_sets)) {
					const local = entities.filter((e) => e.connectionId !== 'internal')
					for (const a of local) {
						assert.equal(a.connectionId, connectionId)
						const def = actions[a.definitionId],
							options = unwrap(a.options)
						assert.ok(def, a.definitionId)
						for (const field of def.options) {
							if (field.type === 'static-text') continue
							assert.ok(field.id in options, a.definitionId + '.' + field.id)
							if (field.choices) assert.ok(field.choices.some((choice) => choice.id === options[field.id]))
						}
						const before = packets.length
						await def.callback({ options })
						assert.equal(packets.length, before + 1)
						assert.match(decodePacket(packets.at(-1))[0].address, /^\/cuecapture\/17\//)
					}
					if (local.length) {
						assert.ok(nativeIds.has('sdplus_' + source.id.replaceAll('-', '_')))
						assert.deepEqual(
							native.steps[stepIndex][set],
							local.map((e) => ({
								actionId: e.definitionId,
								options: Object.fromEntries(
									Object.entries(e.options).map(([key, v]) => [key, v.isExpression ? v : v.value]),
								),
							})),
						)
					}
				}
			}
			for (const f of b.feedbacks.filter((e) => e.connectionId !== 'internal')) {
				assert.equal(f.connectionId, connectionId)
				assert.ok(feedbacks[f.definitionId])
				assert.ok(native.feedbacks.some((n) => n.feedbackId === f.definitionId && n.style?.png64 === f.style?.png64))
			}
		}
	}
}
function receive(path, value) {
	const [message] = decodePacket(encodeMessage('/cuecapture/17/out/' + path, [value]))
	dispatchOscMessage(instance.state, message, 17)
}
function evaluate(f) {
	return feedbacks[f.definitionId].callback({ options: unwrap(f.options) })
}
const [transport, panels] = pages
// The jog selector and rotary behavior are identical on both pages.
for (const row of [2, 3]) {
	const ignoreEntityIds = (key, value) => (key === 'id' ? undefined : value)
	assert.equal(JSON.stringify(panels[row][0], ignoreEntityIds), JSON.stringify(transport[row][0], ignoreEntityIds))
}
const zoom = panels[2][1]
assert.equal(zoom.options.stepProgression, 'auto')
assert.deepEqual(unwrap(zoom.feedbacks[0].options), { location: 'this', step: 2 })
for (const [index, suffix, args] of [
	[0, 'zoom', [100]],
	[1, 'zoom/fit', []],
]) {
	const [action] = zoom.steps[index].action_sets.down
	await actions[action.definitionId].callback({ options: unwrap(action.options) })
	assert.deepEqual(decodePacket(packets.pop())[0], {
		address: '/cuecapture/17/playback/deck/active/timeline/' + suffix,
		args,
	})
}
const zoomKnob = panels[3][1].steps[0].action_sets
assert.equal(zoomKnob.down.length, 1)
const [pressZoom] = zoomKnob.down
assert.equal(pressZoom.connectionId, 'internal')
assert.equal(pressZoom.definitionId, 'button_pressrelease')
assert.deepEqual(unwrap(pressZoom.options), { location: '$(this:page)/2/$(this:column)', force: false, duration: 0 })
for (const direction of ['rotate_left', 'rotate_right']) {
	assert.equal(zoomKnob[direction][0].definitionId, 'deck_timeline_zoom_step')
}
assert.equal(panels[3][2].steps[0].action_sets.rotate_right[0].definitionId, 'deck_timeline_pan_step')
for (const page of pages) assert.equal(page[2][0].style.text, '$(CueCapture_SDPlus:active_deck_position)')
const cueStyle = transport[2][1].style
assert.equal(cueStyle.textExpression, true)
assert.ok(cueStyle.text.includes('$(CueCapture_SDPlus:active_deck_cue_title)'))
assert.equal(presets.sdplus_cue_scene_step.style.text, cueStyle.text)
const mixStyle = transport[2][2].style
assert.equal(mixStyle.textExpression, true)
assert.ok(mixStyle.text.includes('$(CueCapture_SDPlus:active_deck_mix_opacity)'))
assert.equal(presets.sdplus_mix_mode.style.text, mixStyle.text)
const pauseKey = transport[0][2]
const [pauseAction] = pauseKey.steps[0].action_sets.down
await actions[pauseAction.definitionId].callback({ options: unwrap(pauseAction.options) })
assert.equal(decodePacket(packets.pop())[0].address, '/cuecapture/17/recording/togglepause')
for (const status of ['idle', 'recording', 'paused', 'recording', 'stopped']) {
	receive('recording', status)
	assert.equal(evaluate(pauseKey.feedbacks[0]), status === 'paused')
}
for (const [column, name] of ['cuelist', 'timeline', 'files'].entries()) {
	const f = panels[0][column].feedbacks[0]
	for (const status of ['expanded', 'collapsed']) {
		receive('playback/panel/' + name, status)
		assert.equal(evaluate(f), status === 'collapsed')
	}
}
for (const status of ['shown', 'hidden']) {
	receive('playback/cuelist/filter/cues', status)
	assert.equal(evaluate(panels[1][2].feedbacks[0]), status === 'hidden')
}
for (const status of ['on', 'off']) {
	receive('playback/mixer/channel/0/mute', status)
	for (const page of pages) assert.equal(evaluate(page[2][3].feedbacks[0]), status === 'on')
}
const [recording, flash, paused] = transport[0][3].feedbacks
receive('recording', 'recording')
assert.equal(evaluate(recording), true)
const originalNow = Date.now
try {
	Date.now = () => 100
	assert.equal(evaluate(flash).bgcolor, 0xe84949)
	Date.now = () => 700
	assert.equal(evaluate(flash).bgcolor, 0x600f18)
} finally {
	Date.now = originalNow
}
for (const status of ['paused', 'recording', 'paused', 'stopped', 'idle', 'fault']) {
	receive('recording', status)
	assert.equal(evaluate(paused), status === 'paused')
	assert.equal(evaluate(recording), status === 'recording')
	if (status !== 'recording') assert.deepEqual(evaluate(flash), {})
}
const currentCueActions = panels[1][3].steps[0].action_sets.down
assert.equal(currentCueActions.length, 1)
const [currentCue] = currentCueActions
await actions[currentCue.definitionId].callback({ options: unwrap(currentCue.options) })
assert.deepEqual(decodePacket(packets.pop())[0], {
	address: '/cuecapture/17/playback/deck/active/cue/current',
	args: [],
})
const cueEnd = transport[2][1].steps[0].action_sets.down[0]
const knobPress = transport[3][1].steps[0].action_sets.down
assert.equal(knobPress.length, 1)
assert.equal(knobPress[0].definitionId, cueEnd.definitionId)
assert.deepEqual(knobPress[0].options, cueEnd.options)
assert.equal(cueEnd.definitionId, 'deck_cue_end')
assert.equal(cueEnd.options.cue.isExpression, true)
assert.ok(cueEnd.options.cue.value.includes('$(CueCapture_SDPlus:active_deck_cue_title)'))
await actions[cueEnd.definitionId].callback({ options: { ...unwrap(cueEnd.options), cue: '326.2' } })
assert.deepEqual(decodePacket(packets.pop())[0], {
	address: '/cuecapture/17/playback/deck/active/cue/end',
	args: ['326.2'],
})
const countBeforeBlankCue = packets.length
await actions[cueEnd.definitionId].callback({ options: { deck: 'active', cue: '' } })
assert.equal(packets.length, countBeforeBlankCue)
for (const tab of [transport[1][1], panels[1][1]]) {
	assert.deepEqual(tab.style, panels[1][1].style)
	const [press] = tab.steps[0].action_sets.down
	await actions[press.definitionId].callback({ options: unwrap(press.options) })
	assert.deepEqual(decodePacket(packets.pop())[0], { address: '/cuecapture/17/playback/active-deck/next', args: [] })
	assert.equal(tab.feedbacks[0].definitionId, 'bank_pushed')
	assert.deepEqual(tab.feedbacks[0].style, panels[1][1].feedbacks[0].style)
}
assert.equal(panels[0][3].steps[0].action_sets.down[0].definitionId, 'deck_follow_visibility')
for (const page of pages) {
	assert.equal(page[2][3].style.text, '$(CueCapture_SDPlus:mixer_channel_0_volume)')
	assert.equal(page[2][3].style.alignment, 'center:bottom')
}
console.log(
	'Validated two pages, ' + nativeIds.size + ' module presets and ' + packets.length + ' module action assignments.',
)
