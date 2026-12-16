import { vi } from "vitest";
// the auth provider never loads; auth stays uninitialised (signed out)
vi.mock("../../src/ts/auth/providers/dazi", () => ({}));
