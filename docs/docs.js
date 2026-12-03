// Copy buttons, the current section in the contents, and a closed contents list on phones.
// Shared by every language; button labels come from data-copy-* on <html>. The page works without it.
const labels = {
  copy: document.documentElement.dataset.copy ?? "Copy",
  copied: document.documentElement.dataset.copied ?? "Copied",
  copyLabel: document.documentElement.dataset.copyLabel ?? "Copy code",
};
for (const pre of document.querySelectorAll("pre.code")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy";
  button.textContent = labels.copy;
  button.setAttribute("aria-label", labels.copyLabel);
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(pre.querySelector("code").innerText);
    button.textContent = labels.copied;
    setTimeout(() => (button.textContent = labels.copy), 1500);
  });
  pre.append(button);
}
const toc = document.getElementById("toc");
if (matchMedia("(max-width: 900px)").matches) toc.open = false;
toc.addEventListener("click", (event) => {
  if (event.target.closest("a") && matchMedia("(max-width: 900px)").matches) toc.open = false;
});
const links = new Map([...toc.querySelectorAll("a")].map((a) => [a.getAttribute("href").slice(1), a]));
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    for (const a of links.values()) a.removeAttribute("aria-current");
    links.get(entry.target.id)?.setAttribute("aria-current", "true");
  }
}, { rootMargin: "-60px 0px -70% 0px" });
for (const id of links.keys()) {
  const target = document.getElementById(id);
  if (target) observer.observe(target);
}
