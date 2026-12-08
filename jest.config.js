const { pathsToModuleNameMapper } = require("ts-jest");
const { compilerOptions } = require("./tsconfig.json");

// Files under node_modules that Jest cannot run as published, so ts-jest compiles them to CommonJS:
// - @faker-js/faker ships ES modules only;
// - the MongoDB driver loads "os" through a dynamic import(), which the Jest sandbox rejects
//   (the handshake then goes out without client metadata and the connection never opens).
const compiled_node_modules = [
	"@faker-js/faker/.+\\.js",
	"(.+/)?mongodb/lib/runtime_adapters\\.js",
].join("|");

module.exports = {
	testEnvironment: "node",
	moduleNameMapper: pathsToModuleNameMapper(compilerOptions.paths, {
		prefix: "<rootDir>/",
	}),
	transform: {
		"^.+\\.tsx?$": "ts-jest",
		[`/node_modules/(${compiled_node_modules})$`]: "ts-jest",
	},
	transformIgnorePatterns: [`/node_modules/(?!(${compiled_node_modules})$)`],
	setupFiles: ["<rootDir>/jest.setup.js"],
	testTimeout: 15000,
	coverageReporters: ["text", "text-summary"],
};
