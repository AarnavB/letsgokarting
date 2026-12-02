import RAPIER from "@dimforge/rapier3d-compat";

let initializationPromise: Promise<void> | null = null;

/**
 * Initializes the compatibility build's embedded WASM runtime.
 * The shared promise prevents concurrent simulation instances from racing initialization.
 */
export async function initializeRapier(): Promise<void> {
  if (initializationPromise === null) {
    initializationPromise = RAPIER.init().catch((error: unknown) => {
      initializationPromise = null;
      throw error;
    });
  }

  await initializationPromise;
}
