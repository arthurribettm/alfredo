// Filtering only. Findings have their own address through CSS :target, so links work without this file.
const form = document.querySelector(".filters");
const rows = [...document.querySelectorAll(".rows li")];
const status = document.getElementById("shown");
const empty = document.querySelector(".empty");

function apply() {
  const wanted = Object.fromEntries(new FormData(form));
  for (const row of rows) {
    row.hidden = Object.entries(wanted).some(([name, value]) => value && !row.dataset[name].split(" ").includes(value));
  }
  for (const group of document.querySelectorAll(".group")) {
    const left = group.querySelectorAll("li:not([hidden])").length;
    group.hidden = !left;
    group.querySelector(".n").textContent = left;
  }
  const left = rows.filter((row) => !row.hidden).length;
  status.textContent = `${left} of ${rows.length} findings`;
  empty.hidden = left > 0;
}

form.addEventListener("change", apply);
// The reset event fires before the fields change.
form.addEventListener("reset", () => setTimeout(apply));
form.addEventListener("submit", (event) => event.preventDefault());
apply();
