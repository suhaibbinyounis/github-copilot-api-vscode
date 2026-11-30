export const DEFAULT_MAX_TOOLS = 128;

export interface ToolFilterConfig {
	include: string[];
	exclude: string[];
	maxTools: number;
}

export interface ToolFilterResult<T> {
	tools: T[];
	excludedCount: number;
	truncatedCount: number;
}

function normalizePatterns(patterns: unknown): string[] {
	if (!Array.isArray(patterns)) {
		return [];
	}

	return patterns
		.filter((pattern): pattern is string => typeof pattern === 'string')
		.map(pattern => pattern.trim())
		.filter(pattern => pattern.length > 0);
}

/**
 * Normalizes raw tool filter configuration values with safe defaults.
 */
export function normalizeToolFilterConfig(config?: Partial<ToolFilterConfig>): ToolFilterConfig {
	const rawMax = config?.maxTools;
	const maxTools = typeof rawMax === 'number' && Number.isFinite(rawMax)
		? Math.max(1, Math.floor(rawMax))
		: DEFAULT_MAX_TOOLS;

	return {
		include: normalizePatterns(config?.include),
		exclude: normalizePatterns(config?.exclude),
		maxTools,
	};
}

/**
 * Compiles a glob pattern (supporting `*` and `?` wildcards) into a case-insensitive RegExp.
 */
export function compileGlobPattern(pattern: string): RegExp {
	const escaped = pattern
		.trim()
		.replace(/[.+^${}()|[\]\\]/g, '\\$&')
		.replace(/\*/g, '.*')
		.replace(/\?/g, '.');
	return new RegExp(`^${escaped}$`, 'i');
}

/**
 * Matches a tool name against a glob pattern (`*` and `?` wildcards, case-insensitive).
 */
export function globMatch(pattern: string, name: string): boolean {
	const trimmed = pattern.trim();
	if (!trimmed) {
		return false;
	}
	return compileGlobPattern(trimmed).test(name);
}

/**
 * Filters tools by include/exclude glob patterns and caps the remaining count to `maxTools - reservedSlots`.
 */
export function filterTools<T>(
	tools: readonly T[],
	getName: (tool: T) => string,
	config?: Partial<ToolFilterConfig>,
	reservedSlots = 0
): ToolFilterResult<T> {
	const normalized = normalizeToolFilterConfig(config);
	const includeMatchers = normalized.include.map(compileGlobPattern);
	const excludeMatchers = normalized.exclude.map(compileGlobPattern);

	let filtered: T[] = [];
	let excludedCount = 0;

	for (const tool of tools) {
		const name = getName(tool);
		if (includeMatchers.length > 0 && !includeMatchers.some(rx => rx.test(name))) {
			excludedCount++;
			continue;
		}
		if (excludeMatchers.some(rx => rx.test(name))) {
			excludedCount++;
			continue;
		}
		filtered.push(tool);
	}

	const reserved = Number.isFinite(reservedSlots) ? Math.max(0, Math.floor(reservedSlots)) : 0;
	const available = Math.max(0, normalized.maxTools - reserved);
	let truncatedCount = 0;
	if (filtered.length > available) {
		truncatedCount = filtered.length - available;
		filtered = filtered.slice(0, available);
	}

	return {
		tools: filtered,
		excludedCount,
		truncatedCount,
	};
}

/**
 * Caps a list of tools to `maxTools` to stay within the VS Code LM per-request limit.
 */
export function capTools<T>(tools: readonly T[], maxTools: number): { tools: T[]; truncatedCount: number } {
	const limit = Number.isFinite(maxTools) ? Math.max(1, Math.floor(maxTools)) : DEFAULT_MAX_TOOLS;
	if (tools.length <= limit) {
		return { tools: [...tools], truncatedCount: 0 };
	}
	return {
		tools: tools.slice(0, limit),
		truncatedCount: tools.length - limit,
	};
}
