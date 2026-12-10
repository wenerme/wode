OUTPUT ?= $(CURDIR)/parser.js

.PHONY: gen
gen:
	pnpm dlx --yes peggy@5.1.1 "$(CURDIR)/parser.peggy" --format es --cache --allowed-start-rules Main --output "$(OUTPUT)"
