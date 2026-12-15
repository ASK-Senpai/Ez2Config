function known(value) {
    return value !== null && value !== undefined;
}

function positiveNumber(value) {
    return typeof value === "number"
        && Number.isFinite(value)
        && value > 0;
}

function normalize(value) {
    return String(value ?? "").trim().toLowerCase();
}

function asArray(value) {
    if (!known(value)) {
        return [];
    }

    return Array.isArray(value) ? value : [value];
}

function hasValue(values, expected) {
    const target = normalize(expected);
    return values.some((value) => normalize(value) === target);
}

function checkM2Storage(board, storage, addIssue, pass, quantity) {
    const slots = Array.isArray(board.m2Slots) ? board.m2Slots : [];
    const protocol = normalize(storage.interface);
    const formFactor = normalize(storage.formFactor);
    const expectedProtocol = protocol.includes("nvme")
        ? "nvme"
        : protocol.includes("sata")
            ? "sata"
            : null;

    if (!expectedProtocol || !formFactor) {
        addIssue(
            "unverified",
            "M2_DETAILS",
            "Verify the M.2 slot protocol and supported drive length."
        );
        return;
    }

    const matches = slots.filter((slot) => {
        const protocolMatches = hasValue(slot.interfaces ?? [], expectedProtocol);
        const sizeMatches = hasValue(slot.formFactors ?? [], formFactor);
        return protocolMatches && sizeMatches;
    });

    if (!matches.length) {
        addIssue(
            "unverified",
            "M2_DETAILS",
            "No verified M.2 slot matches this drive's protocol and form factor."
        );
        return;
    }

    if (matches.length < quantity) {
        addIssue("unverified", "M2_QUANTITY_UNKNOWN", "Verify sufficient matching M.2 slots for all selected drives.");
        return;
    }

    const laneLimited = expectedProtocol === "nvme"
        && positiveNumber(storage.pcieLanes)
        && matches.every((slot) => positiveNumber(slot.pcieLanes)
            && slot.pcieLanes < storage.pcieLanes);

    if (laneLimited) {
        addIssue(
            "warning",
            "M2_LANE_LIMIT",
            "The verified M.2 slot provides fewer PCIe lanes than the drive lists; the drive may operate with reduced bandwidth."
        );
        return;
    }

    pass(
        "M2_PROTOCOL_AND_SIZE",
        "A motherboard M.2 slot lists the drive's protocol and form factor."
    );
}

export function checkCompatibility(build, cpuSupport = null, quantities = {}) {
    const issues = [];
    const passed = [];
    const cpu = build.cpu?.specifications;
    const gpu = build.gpu?.specifications;
    const board = build.motherboard?.specifications;
    const ram = build.ram?.specifications;
    const storage = build.storage?.specifications;
    const psu = build.psu?.specifications;

    function addIssue(severity, code, message) {
        issues.push({ severity, code, message });
    }

    function pass(code, message) {
        passed.push({ code, message });
    }

    // CPU and motherboard socket
    if (cpu && board) {
        if (!cpu.socket || !board.socket) {
            addIssue("unverified", "CPU_SOCKET_UNKNOWN", "CPU or motherboard socket information is unavailable.");
        } else if (normalize(cpu.socket) !== normalize(board.socket)) {
            addIssue("error", "CPU_SOCKET_MISMATCH", "The processor and motherboard use different sockets.");
        } else {
            pass("CPU_SOCKET_MATCH", "Processor and motherboard sockets match.");

            if (cpuSupport?.status === "verified") {
                pass("CPU_SUPPORTED", "The motherboard manufacturer lists this processor as supported.");

                const revisionRequirements = cpuSupport.revisionRequirements ?? [];
                const requirements = revisionRequirements.length
                    ? revisionRequirements
                        .filter((item) => item.minimumBios)
                        .map((item) => `${item.boardRevision ?? "Any revision"}: BIOS ${item.minimumBios}`)
                    : [...new Set(cpuSupport.minimumBiosVersions ?? [])].map((version) => `BIOS ${version}`);

                addIssue("warning", "BIOS_CHECK", requirements.length
                    ? `Check installed BIOS (${[...new Set(requirements)].join(", ")}).`
                    : "Verify the required BIOS version before installation.");
            } else {
                addIssue("unverified", "CPU_SUPPORT_UNKNOWN", "Exact processor support has not been verified for this motherboard.");
            }
        }
    }

    // RAM and motherboard memory type, capacity, and slots
    if (ram && board) {
        const boardTypes = asArray(board.memoryType).map(normalize);
        const ramType = normalize(ram.memoryType);

        if (!boardTypes.length || !ramType) {
            addIssue("unverified", "RAM_TYPE_UNKNOWN", "Motherboard or RAM memory type is unavailable.");
        } else if (!boardTypes.includes(ramType)) {
            addIssue("error", "RAM_TYPE_MISMATCH", "The motherboard does not support this RAM generation.");
        } else {
            pass("RAM_TYPE_MATCH", "RAM generation is supported by the motherboard.");
        }

        if (positiveNumber(ram.capacityGB) && positiveNumber(board.maxMemoryGB)) {
            if (ram.capacityGB > board.maxMemoryGB) {
                addIssue("error", "RAM_CAPACITY_EXCEEDED", "Selected RAM exceeds the motherboard memory capacity.");
            } else {
                pass("RAM_CAPACITY_MATCH", "RAM capacity is within motherboard limits.");
            }
        } else {
            addIssue("unverified", "RAM_CAPACITY_UNKNOWN", "Motherboard memory capacity could not be verified.");
        }

        if (positiveNumber(ram.moduleCount) && positiveNumber(board.memorySlots)) {
            if (ram.moduleCount > board.memorySlots) {
                addIssue("error", "RAM_SLOTS_EXCEEDED", "The RAM kit requires more slots than the motherboard provides.");
            } else {
                pass("RAM_SLOTS_MATCH", "The motherboard has enough memory slots.");
            }
        } else {
            addIssue("unverified", "RAM_SLOTS_UNKNOWN", "Memory slot compatibility could not be verified.");
        }
    }

    // CPU memory controller
    if (cpu && ram) {
        const supportedTypes = asArray(cpu.memoryTypes).map(normalize);
        const ramType = normalize(ram.memoryType);

        if (!supportedTypes.length || !ramType) {
            addIssue("unverified", "CPU_RAM_TYPE_UNKNOWN", "Processor memory support could not be verified.");
        } else if (!supportedTypes.includes(ramType)) {
            addIssue("error", "CPU_RAM_TYPE_MISMATCH", "The processor does not support this RAM generation.");
        } else {
            pass("CPU_RAM_TYPE_MATCH", "The processor supports this memory generation.");
        }

        if (positiveNumber(cpu.maxMemoryGB) && positiveNumber(ram.capacityGB)
            && ram.capacityGB > cpu.maxMemoryGB) {
            addIssue("error", "CPU_RAM_CAPACITY", "RAM capacity exceeds the processor memory limit.");
        }

        if (positiveNumber(cpu.maxMemoryMTs) && positiveNumber(ram.speedMTs)
            && ram.speedMTs > cpu.maxMemoryMTs) {
            addIssue("warning", "RAM_SPEED", "Selected RAM exceeds the CPU's listed memory speed. Rated speed may require an overclocking profile or may operate at a lower speed.");
        }
    }

    // Storage connectivity uses the V2 M.2 slot records.
    if (board && storage) {
        const quantity = quantities.storage ?? 1;
        const protocol = normalize(storage.interface);
        const formFactor = normalize(storage.formFactor);

        if (protocol.includes("sata") && formFactor.includes("m.2")) {
            checkM2Storage(board, storage, addIssue, pass, quantity);
        } else if (protocol.includes("sata")) {
            if (board.sataPorts === 0) {
                addIssue("error", "SATA_UNSUPPORTED", "The motherboard has no SATA ports.");
            } else if (positiveNumber(board.sataPorts) && board.sataPorts < quantity) {
                addIssue("error", "SATA_PORT_COUNT", "The selected drives exceed the number of listed SATA ports.");
            } else if (positiveNumber(board.sataPorts)) {
                pass("SATA_SUPPORTED", "SATA connectivity is available.");
            } else {
                addIssue("unverified", "SATA_UNKNOWN", "SATA connectivity could not be verified.");
            }
        } else if (protocol.includes("nvme") || formFactor.includes("m.2")) {
            checkM2Storage(board, storage, addIssue, pass, quantity);
        } else {
            addIssue("unverified", "STORAGE_INTERFACE_UNKNOWN", "Storage interface compatibility could not be verified.");
        }
    }

    // GPU expansion uses the schema's electrical lane count for its x16 slot.
    if (gpu && board) {
        if (board.pcieX16Lanes === 0) {
            addIssue("error", "GPU_SLOT_MISSING", "The motherboard lists no PCIe x16 slot lanes.");
        } else if (positiveNumber(board.pcieX16Lanes)) {
            pass("GPU_SLOT_AVAILABLE", "A PCIe x16 expansion slot is available.");
        } else {
            addIssue("unverified", "GPU_SLOT_UNKNOWN", "Graphics card expansion slot support could not be verified.");
        }
    }

    // Manufacturer-recommended PSU wattage
    if (gpu && psu) {
        const required = gpu.recommendedPsuWatts;
        const available = psu.wattage;

        if (positiveNumber(required) && positiveNumber(available)) {
            if (available < required) {
                addIssue("warning", "PSU_BELOW_RECOMMENDATION", `The GPU manufacturer recommends a ${required}W PSU. Selected PSU: ${available}W.`);
            } else {
                pass("PSU_RECOMMENDATION", "PSU meets the GPU manufacturer's listed wattage recommendation.");
            }
        } else {
            addIssue("unverified", "PSU_REQUIREMENT_UNKNOWN", "GPU power supply requirements could not be verified.");
        }

        addIssue("unverified", "GPU_POWER_CONNECTORS", "GPU power connector compatibility requires verification.");
    }

    // Integrated graphics and board display outputs
    if (cpu && !gpu) {
        if (cpu.hasIntegratedGraphics === false) {
            addIssue("error", "GRAPHICS_MISSING", "The processor has no integrated graphics. A dedicated GPU is required for normal display output.");
        } else if (cpu.hasIntegratedGraphics === true) {
            addIssue("unverified", "DISPLAY_OUTPUT_UNKNOWN", "Verify that the motherboard provides a supported display output.");
        } else {
            addIssue("unverified", "GRAPHICS_UNKNOWN", "Processor integrated graphics support is unknown.");
        }
    }

    const requiredCategories = ["cpu", "motherboard", "ram", "storage", "psu"];
    const missing = requiredCategories.filter((category) => !build[category]);
    let status = "compatible";

    if (issues.some((issue) => issue.severity === "error")) {
        status = "incompatible";
    } else if (issues.some((issue) => issue.severity === "warning")) {
        status = "warning";
    } else if (issues.some((issue) => issue.severity === "unverified")) {
        status = "unverified";
    } else if (missing.length > 0) {
        status = "incomplete";
    }

    return {
        status,
        complete: missing.length === 0,
        missing,
        issues,
        passed
    };
}
