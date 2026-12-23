import { denoRuntime } from "./runtime.ts";
import { createProtectedRiskHandler } from "./access.ts";

// Keep paid inference disabled until real verified identity, server grants and
// persistent quota reservation are wired and independently validated.
denoRuntime().serve(createProtectedRiskHandler());
