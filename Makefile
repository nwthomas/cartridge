.PHONY: build check clean compile-db core migrate core-check core-debug default-library dev fmt fmt-check fmt-c fmt-check-c fmt-ts fmt-check-ts help i install lint lint-c lint-ts preview s3-cors test test-roms typecheck

CORE := src/core/wasm/mgba.js
ENSURE_CORE = @test -f $(CORE) || $(MAKE) core
C_SOURCES := $(wildcard native/*.c native/*.h)
CLANG_FORMAT ?= $(if $(shell command -v xcrun),xcrun clang-format,clang-format)

check: fmt-check lint typecheck test ## Run everything CI runs (needs the core: make core)

build: ## Build the production Next.js app into .next/ (builds the core first if missing)
	$(ENSURE_CORE)
	bun run build

clean: ## Remove build output (native build dir, .next/); keeps the committed core
	rm -rf build .next dist

compile-db: ## Write compile_commands.json so editors find the C headers (also run by `make core`)
	./scripts/compile-db.sh

core: ## Compile the mGBA core + C glue to WebAssembly (release, -O3)
	./scripts/build-core.sh release

core-check: core ## Rebuild the core and fail if it differs from the committed one (deploys ship the committed core)
	@if [ -n "$$(git status --porcelain -- src/core/wasm)" ]; then \
		git status --short -- src/core/wasm; \
		echo "core-check: src/core/wasm doesn't match the source. Run \`make core\` and commit it." >&2; \
		exit 1; \
	fi

core-debug: ## Compile the mGBA core with debug info and assertions
	./scripts/build-core.sh debug

fmt: fmt-ts fmt-c ## Format TypeScript and C

fmt-c: ## Format native/ with clang-format
	$(CLANG_FORMAT) -i $(C_SOURCES)

fmt-check: fmt-check-ts fmt-check-c ## Check formatting of TypeScript and C without changing files

fmt-check-c: ## Check native/ formatting with clang-format
	$(CLANG_FORMAT) --dry-run -Werror $(C_SOURCES)

fmt-check-ts: ## Check TypeScript formatting with oxfmt
	bun run fmt:check

fmt-ts: ## Format TypeScript (and JSON, HTML, CSS) with oxfmt
	bun run fmt

default-library: ## Make DIR the library new accounts start with (ROMs + optional Game.gba.sav saves); no DIR lists it
	bun scripts/default-library.ts $(DIR)

dev: ## Start the Next.js dev server on :3000 (builds the core first if missing)
	$(ENSURE_CORE)
	bun run dev

help: ## List available commands
	@grep -E '^[a-zA-Z0-9_ -]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install i: ## Install JS dependencies and fetch the mGBA submodule
	git submodule update --init vendor/mgba
	bun install

lint: lint-ts lint-c ## Run every linter with warnings as errors

lint-c: ## Compile native/ strictly and run clang-tidy on it (needs emsdk, brew install llvm)
	./scripts/lint-c.sh

lint-ts: ## Lint TypeScript with oxlint, warnings as errors
	bun run lint

migrate: ## Apply db/migrations/*.sql to DATABASE_URL (each once, in order)
	bun scripts/migrate.ts

preview: ## Serve the production build locally (run `make build` first)
	bun run start

s3-cors: ## Allow the app's origins to upload/download ROMs in the bucket, e.g. ORIGINS="https://my.app http://localhost:3000"
	bun scripts/s3-cors.ts $(ORIGINS)

test: ## Run the unit tests with bun test
	bun run test

test-roms: ## Assemble cartridge's own GB/GBC/GBA input-test ROMs into test-roms/build/ (needs rgbds + llvm)
	./scripts/build-test-roms.sh

typecheck: ## Type-check the app without emitting
	bun run typecheck
