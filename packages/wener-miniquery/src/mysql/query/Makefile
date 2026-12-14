OUTPUT ?= $(CURDIR)/parser.js

.PHONY: gen
gen:
	pnpm dlx --yes peggy@5.1.1 "$(CURDIR)/../ast/parser.peggy" "$(CURDIR)/entry.peggy" --format es --allowed-start-rules QueryMain,Comments --output "$(OUTPUT)"
