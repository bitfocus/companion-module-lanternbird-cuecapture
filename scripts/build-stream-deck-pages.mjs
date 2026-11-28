import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const root = new URL('../', import.meta.url)
const read = (path) => readFile(new URL(path, root))
const write = (path, value) => writeFile(new URL(path, root), value)
const layout = JSON.parse(await read('assets/stream-deck-plus/pages.json'))
const { version } = JSON.parse(await read('package.json'))
const manifest = JSON.parse(await read('companion/manifest.json'))
const folder = 'examples/stream-deck-plus'
await mkdir(new URL(folder + '/', root), { recursive: true })
const moduleLabel = 'CueCapture_SDPlus'
const moduleRef = 'stream-deck-plus-cuecapture'
const presets = {}
const sections = []
const art = new Map()
function image(key) {
	if (!art.has(key)) throw new Error('Missing button image: ' + key)
	return art.get(key)
}
for (const page of layout) {
	for (const button of page.rows.flat().filter(Boolean)) {
		for (const key of [button.icon, ...button.feedbacks.map((f) => f.icon)].filter(Boolean)) {
			if (!art.has(key)) art.set(key, (await read('assets/stream-deck-plus/png/' + key + '.png')).toString('base64'))
		}
	}
}
function style(button) {
	const variable = button.readout ? '$(' + moduleLabel + ':' + button.readout + ')' : ''
	let text = variable
	if (button.readoutAsPercent) {
		text = `${variable} == undefined || ${variable} === '' ? '' : concat(round(${variable} * 100), '%')`
	} else if (button.readoutAsCue) {
		const heading = `split(${variable}, ' - ')[0]`
		text = `${variable} == undefined || ${variable} === '' ? '' : (substr(${variable}, 0, 4) == 'Cue ' ? substr(${heading}, 4) : ${heading})`
	}
	return {
		text,
		...(text !== variable && { textExpression: true }),
		size: button.readoutSize ?? '14',
		color: 0xf5f1e8,
		bgcolor: 0x101411,
		show_topbar: false,
		alignment: button.readout ? 'center:bottom' : 'center:center',
		pngalignment: 'center:center',
		png64: image(button.icon),
	}
}
function exportEntity(entity, type, location) {
	const id = createHash('sha256').update(location).digest('hex').slice(0, 20)
	const options = Object.fromEntries(
		Object.entries(entity.options).map(([key, val]) => {
			if (typeof val === 'object' && val !== null && 'isExpression' in val) return [key, val]
			return [key, { isExpression: false, value: val }]
		}),
	)
	return {
		id,
		type,
		connectionId: entity.internal ? 'internal' : moduleRef,
		definitionId: entity.internal ?? entity[type],
		options,
		children: {},
		upgradeIndex: -1,
		...(type === 'feedback' && { isInverted: { value: false, isExpression: false } }),
		...(entity.icon && { style: { png64: image(entity.icon) } }),
	}
}
for (const [index, page] of layout.entries()) {
	const pageNumber = index + 1
	const controls = {}
	const presetIds = []
	for (const [row, buttons] of page.rows.entries()) {
		controls[row] = {}
		for (const [col, button] of buttons.entries()) {
			if (!button) continue
			const location = [pageNumber, row, col].join('/')
			const steps = {}
			const moduleSteps = []
			for (const [stepNumber, sets] of button.steps.entries()) {
				const actionSets = { down: [], up: [] }
				const presetStep = { down: [], up: [] }
				for (const [set, actions] of Object.entries(sets)) {
					actionSets[set] = actions.map((a, i) => exportEntity(a, 'action', [location, stepNumber, set, i].join('/')))
					presetStep[set] = actions.filter((a) => a.action).map((a) => ({ actionId: a.action, options: a.options }))
				}
				steps[stepNumber] = { action_sets: actionSets, options: { runWhileHeld: [] } }
				moduleSteps.push(presetStep)
			}
			const feedbacks = button.feedbacks.map((f, i) => exportEntity(f, 'feedback', location + '/feedback/' + i))
			controls[row][col] = {
				type: 'button',
				style: style(button),
				options: { stepProgression: button.manual ? 'manual' : 'auto', stepExpression: '', rotaryActions: row === 3 },
				steps,
				feedbacks,
				localVariables: [],
			}
			// Module presets can reference only the module's own definitions. The page
			// files above also carry Companion's navigation and transient press actions.
			const hasModuleAction = moduleSteps.some((step) => Object.values(step).some((actions) => actions.length))
			const readoutOnly = button.readout && button.steps.every((step) => Object.keys(step).length === 0)
			if (!hasModuleAction && !readoutOnly) continue
			const key = 'sdplus_' + button.id.replaceAll('-', '_')
			presets[key] = {
				type: 'simple',
				name: button.title,
				style: style(button),
				steps: moduleSteps,
				options: { stepAutoProgress: !button.manual },
				feedbacks: button.feedbacks
					.filter((f) => f.feedback)
					.map((f) => ({
						feedbackId: f.feedback,
						options: f.options,
						...(f.icon && { style: { png64: image(f.icon) } }),
					})),
			}
			presetIds.push(key)
		}
	}
	sections.push({ id: 'sdplus-page-' + pageNumber, name: page.name, type: 'simple', presets: presetIds })
	const data = {
		version: 12,
		type: 'page',
		oldPageNumber: pageNumber,
		connectionCollections: [],
		page: {
			id: 'sdplus-page-' + pageNumber,
			name: page.name,
			controls,
			gridSize: { minRow: 0, maxRow: 3, minColumn: 0, maxColumn: 3 },
		},
		instances: {
			[moduleRef]: {
				moduleInstanceType: 'connection',
				moduleId: manifest.id,
				moduleVersionId: version,
				updatePolicy: 'manual',
				sortOrder: 1,
				label: moduleLabel,
				enabled: false,
				isFirstInit: false,
				lastUpgradeIndex: -1,
				secrets: {},
				config: { host: '127.0.0.1', txPort: 8001, rxPort: 8002, instanceIdRaw: '1' },
			},
		},
	}
	// zlib stamps the build machine's OS into gzip header byte 9; pin it so the
	// committed files come out byte-identical on macOS, Windows and Linux.
	const archive = gzipSync(JSON.stringify(data))
	archive[9] = 0xff
	await write(folder + '/Page-' + pageNumber + '.companionconfig', archive)
}
// Only module presets enter the packaged module. Embed each referenced image once.
const used = new Map()
const presetSource = JSON.stringify(presets, null, '\t').replace(/"png64": "([^"]+)"/g, (_, base64) => {
	const key = [...art].find(([, value]) => value === base64)[0]
	used.set(key, base64)
	return '"png64": images[' + JSON.stringify(key) + ']'
})
const code = `// Generated by scripts/build-stream-deck-pages.mjs. Edit assets/stream-deck-plus instead.
import type { CompanionPresetDefinitions, CompanionPresetSection } from '@companion-module/base'
import type { ModuleSchema } from './main.js'
const images = ${JSON.stringify(Object.fromEntries(used), null, '\t')}
export const streamDeckPresets = ${presetSource} satisfies CompanionPresetDefinitions<ModuleSchema>
export const streamDeckSection: CompanionPresetSection = ${JSON.stringify({ id: 'stream-deck-plus', name: 'Stream Deck +', definitions: sections }, null, '\t')}
`
// eslint-disable-next-line n/no-unpublished-import -- build-time formatter, never loaded by the module
const { format, resolveConfig } = await import('prettier')
await write(
	'src/stream-deck-plus.generated.ts',
	await format(code, { ...(await resolveConfig(new URL('src/presets.ts', root))), parser: 'typescript' }),
)
