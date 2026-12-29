/** Release notes in specification section 7, applied in version order. */
export type HarborlineVersion = "4.2" | "4.3" | "4.4";
export type CustomerLabel = "credit" | "representative";
export type CustomerScreen = "list" | "record";

export function customerLabel(version: HarborlineVersion, screen: CustomerScreen, label: CustomerLabel): string {
  if (label === "credit") {
    return version !== "4.2" ? "Credit line" : "Credit limit";
  }
  return version === "4.4" ? "Account manager" : "Sales rep";
}

/** A stale expectation is a script issue; absence of the current label alone is ambiguous. */
export function classifyCustomerLabelMismatch(version: HarborlineVersion, screen: CustomerScreen, label: CustomerLabel, scriptedLabel: string): "robot-error" | "needs-review" {
  return customerLabel(version, screen, label) === scriptedLabel ? "needs-review" : "robot-error";
}
