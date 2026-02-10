const fs = require("fs");
const path = require("path");
const { marked } = require("marked");

const CONTENT_DIR = path.join(__dirname, "..", "content");
const OUT_DIR = path.join(__dirname);

function relativeFrom(currentSlug, targetHref) {
  const targetPath = targetHref.replace(/^\//, "");
  const depth = currentSlug ? currentSlug.split("/").length : 0;
  return (depth ? "../".repeat(depth) : "") + targetPath;
}

function getTitle(md) {
  const match = md.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}

function formatFolderLabel(segment) {
  return segment
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function collectMdFiles(dir, base = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) {
      files.push(...collectMdFiles(path.join(dir, e.name), rel));
    } else if (e.isFile() && e.name.endsWith(".md")) {
      let slug = rel.replace(/\.md$/, "").replace(/\\/g, "/");
      const name = e.name.replace(/\.md$/, "");
      if (name === "index" && slug) slug = slug === "index" ? "" : slug.replace(/\/index$/, "") || "";
      files.push({ rel, slug, name });
    }
  }
  return files;
}

function buildNavTree(files, titles) {
  const entries = [];
  for (const f of files) {
    entries.push({ slug: f.slug, name: f.name });
  }
  entries.sort((a, b) => (a.slug || "index").localeCompare(b.slug || "index"));

  function addToTree(tree, pathSlug, entryHref, entrySlug) {
    if (!pathSlug) {
      tree.push({ name: titles[""] || "HRF", href: "/index.html" });
      return;
    }
    const parts = pathSlug.split("/");
    let cursor = tree;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      let node = cursor.find((n) => n.segment === part);
      if (!node) {
        const pathSoFar = parts.slice(0, i + 1).join("/");
        const childHref = isLast && entryHref
          ? "/" + entryHref.replace(/^\//, "")
          : "/" + pathSoFar + ".html";
        const displayName = isLast ? (titles[entrySlug] || part) : formatFolderLabel(part);
        node = isLast
          ? { name: displayName, segment: part, href: childHref }
          : { name: formatFolderLabel(part), segment: part, children: [] };
        cursor.push(node);
      } else if (isLast && entryHref) {
        node.href = "/" + entryHref.replace(/^\//, "");
        node.name = titles[entrySlug] || node.name;
      }
      if (node.children) cursor = node.children;
    }
  }

  const tree = [];
  for (const e of entries) {
    const entryHref = e.slug
      ? (e.name === "index" ? e.slug + "/index.html" : e.slug + ".html")
      : "index.html";
    const pathSlug = e.name === "index" ? e.slug : (e.slug || "");
    const entrySlug = e.slug === "" && e.name === "index" ? "" : (e.slug || "");
    if (e.name === "index" && !e.slug) {
      addToTree(tree, "", entryHref, "");
    } else if (pathSlug) {
      addToTree(tree, pathSlug, entryHref, e.slug);
    }
  }

  const hrfFirst = tree.find((n) => n.href === "/index.html");
  if (hrfFirst) {
    const rest = tree.filter((n) => n !== hrfFirst);
    return [hrfFirst, ...rest];
  }
  return tree;
}

function renderNav(nodes, currentSlug, depth = 0, currentSlugForRelative) {
  if (!nodes || nodes.length === 0) return "";
  const slugForRelative = currentSlugForRelative !== undefined ? currentSlugForRelative : currentSlug;
  const ul = nodes
    .map((n) => {
      const href = n.href;
      const active =
        (currentSlug === "" && href === "/index.html") ||
        (currentSlug && (href === "/" + currentSlug + ".html" || href === "/" + currentSlug + "/index.html"));
      const fullHref = href ? relativeFrom(slugForRelative, href) : "";
      const link = href ? `<a href="${escapeHtml(fullHref)}"${active ? ' class="active"' : ""}>${escapeHtml(n.name)}</a>` : `<span class="nav-folder">${escapeHtml(n.name)}</span>`;
      const children = n.children ? renderNav(n.children, currentSlug, depth + 1, slugForRelative) : "";
      return `<li>${link}${children ? `<ul>${children}</ul>` : ""}</li>`;
    })
    .join("");
  return ul;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(navTree, currentSlug, body) {
  const depth = currentSlug ? currentSlug.split("/").length : 0;
  const styleHref = depth ? "../".repeat(depth) + "styles.css" : "styles.css";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>HRF</title>
  <link rel="stylesheet" href="${escapeHtml(styleHref)}">
</head>
<body>
  <header class="site-header">
    <div class="site-header-title">Hardware Readiness Framework</div>
    <div class="site-header-byline">by Yana Sourcing</div>
  </header>
  <div class="site-body">
    <nav class="sidebar">
      <ul class="nav-root">${renderNav(navTree, currentSlug, 0)}</ul>
    </nav>
    <main class="content">${body}</main>
  </div>
  <footer class="site-footer">
    <div class="site-footer-inner">
      <div class="site-footer-line">Hardware Readiness Framework · Maintained by <a href="https://yanasourcing.com">Yana Sourcing</a></div>
      <div class="site-footer-optional">Commercial implementation: <a href="https://platform.yanasourcing.com">Yana Sourcing Platform</a></div>
    </div>
  </footer>
</body>
</html>`;
}

function main() {
  const files = collectMdFiles(CONTENT_DIR);
  const titles = {};
  for (const f of files) {
    const md = fs.readFileSync(path.join(CONTENT_DIR, f.rel), "utf8");
    const t = getTitle(md);
    if (t) titles[f.slug] = t;
  }
  const navTree = buildNavTree(files, titles);

  marked.setOptions({ gfm: true });

  for (const f of files) {
    const mdPath = path.join(CONTENT_DIR, f.rel);
    const md = fs.readFileSync(mdPath, "utf8");
    const body = marked.parse(md);

    const slug = f.slug;
    const isSubfolderIndex = f.name === "index" && slug && slug !== "index";
    const outPath = isSubfolderIndex
      ? path.join(OUT_DIR, slug, "index.html")
      : slug && slug !== "index"
        ? path.join(OUT_DIR, slug + ".html")
        : path.join(OUT_DIR, "index.html");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const currentSlug = slug;
    const html = layout(navTree, currentSlug, body);
    fs.writeFileSync(outPath, html, "utf8");
  }

  const cssPath = path.join(OUT_DIR, "styles.css");
  if (!fs.existsSync(cssPath)) {
    fs.writeFileSync(
      cssPath,
      `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; font-size: 15px; line-height: 1.6; color: #1a1a1a; display: flex; min-height: 100vh; }
.sidebar { width: 220px; flex-shrink: 0; border-right: 1px solid #e0e0e0; padding: 1rem 0; background: #fafafa; }
.nav-root { list-style: none; margin: 0; padding: 0 0 0 0.5rem; }
.nav-root ul { list-style: none; margin: 0; padding-left: 1rem; }
.sidebar a, .sidebar .nav-folder { display: block; padding: 0.25rem 0.5rem; text-decoration: none; color: #333; }
.sidebar a:hover { background: #eee; }
.sidebar a.active { font-weight: 600; background: #e8e8e8; }
.content { flex: 1; padding: 2rem 3rem; max-width: 52rem; }
.content :first-child { margin-top: 0; }
.content h1 { font-size: 1.75rem; margin: 0 0 1rem; }
.content h2 { font-size: 1.25rem; margin: 1.5rem 0 0.5rem; }
.content p { margin: 0 0 0.75rem; }
.content ul, .content ol { margin: 0 0 0.75rem; padding-left: 1.5rem; }
.content strong { font-weight: 600; }
`,
      "utf8"
    );
  }

  console.log("Built", files.length, "pages into site/");
}

main();
