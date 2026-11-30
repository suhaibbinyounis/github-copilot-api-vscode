/// <reference types="mocha" />

import * as assert from 'assert';
import {
	DEFAULT_MAX_TOOLS,
	capTools,
	filterTools,
	globMatch,
	normalizeToolFilterConfig,
} from '../toolFilter.js';

interface NamedTool {
	name: string;
}

function makeTools(names: string[]): NamedTool[] {
	return names.map(name => ({ name }));
}

suite('toolFilter helpers', () => {
	test('globMatch supports * and ? wildcards case-insensitively', () => {
		assert.equal(globMatch('mcp_code-review-g_*', 'mcp_code-review-g_analyze'), true);
		assert.equal(globMatch('mcp_code-review-g_*', 'MCP_CODE-REVIEW-G_diff'), true);
		assert.equal(globMatch('debug_java_*', 'debug_java_launch'), true);
		assert.equal(globMatch('debug_java_*', 'python_debug'), false);
		assert.equal(globMatch('tool_?', 'tool_1'), true);
		assert.equal(globMatch('tool_?', 'tool_12'), false);
		assert.equal(globMatch('exact.name', 'exact_name'), false);
		assert.equal(globMatch('', 'anything'), false);
	});

	test('normalizeToolFilterConfig sanitizes invalid values', () => {
		const config = normalizeToolFilterConfig({
			include: ['  copilot_* ', '', 123 as unknown as string],
			exclude: [' debug_java_* '],
			maxTools: 0,
		});

		assert.deepEqual(config, {
			include: ['copilot_*'],
			exclude: ['debug_java_*'],
			maxTools: 1,
		});

		const defaults = normalizeToolFilterConfig({ maxTools: Number.NaN });
		assert.equal(defaults.maxTools, DEFAULT_MAX_TOOLS);
	});

	test('filterTools applies include then exclude patterns', () => {
		const tools = makeTools([
			'copilot_readFile',
			'copilot_findFiles',
			'mcp_code-review-g_lint',
			'debug_java_attach',
			'python_run',
		]);

		const excludeOnly = filterTools(tools, t => t.name, {
			exclude: ['mcp_code-review-g_*', 'debug_java_*'],
		});
		assert.deepEqual(
			excludeOnly.tools.map(t => t.name),
			['copilot_readFile', 'copilot_findFiles', 'python_run']
		);
		assert.equal(excludeOnly.excludedCount, 2);
		assert.equal(excludeOnly.truncatedCount, 0);

		const includeAndExclude = filterTools(tools, t => t.name, {
			include: ['copilot_*', 'python_*'],
			exclude: ['*_findFiles'],
		});
		assert.deepEqual(
			includeAndExclude.tools.map(t => t.name),
			['copilot_readFile', 'python_run']
		);
		assert.equal(includeAndExclude.excludedCount, 3);
	});

	test('filterTools caps total tools at maxTools (128 default) respecting reserved slots', () => {
		const manyTools = makeTools(Array.from({ length: 139 }, (_, i) => `tool_${i}`));

		const defaultCapped = filterTools(manyTools, t => t.name);
		assert.equal(defaultCapped.tools.length, 128);
		assert.equal(defaultCapped.truncatedCount, 11);

		const withReserved = filterTools(manyTools, t => t.name, { maxTools: 128 }, 10);
		assert.equal(withReserved.tools.length, 118);
		assert.equal(withReserved.truncatedCount, 21);

		const allReserved = filterTools(manyTools, t => t.name, { maxTools: 128 }, 130);
		assert.equal(allReserved.tools.length, 0);
		assert.equal(allReserved.truncatedCount, 139);
	});

	test('capTools truncates lists exceeding maxTools', () => {
		const tools = makeTools(Array.from({ length: 140 }, (_, i) => `t_${i}`));
		const capped = capTools(tools, 128);

		assert.equal(capped.tools.length, 128);
		assert.equal(capped.truncatedCount, 12);
		assert.equal(capped.tools[0].name, 't_0');
		assert.equal(capped.tools[127].name, 't_127');
	});
});
