import { simulateSchedule } from "./simulation";
import { simulationInput, type SimulationRequest } from "./simulation-protocol";
self.onmessage = (event: MessageEvent<SimulationRequest>) => {
  try {
    const {
      generation,
      fingerprint,
      publication,
      courses,
      fixed,
      preferences,
      context,
    } = event.data;
    simulationInput.parse(event.data);
    self.postMessage({
      generation,
      fingerprint,
      publication,
      result: simulateSchedule(courses, fixed, preferences, context),
    });
  } catch {
    self.postMessage({ error: true });
  }
};
