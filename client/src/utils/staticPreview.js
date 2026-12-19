export function staticPreview(files, active, language) {

  // Find the HTML entry file
  const page = language === "HTML"
    ? active
    : Object.keys(files).find(p =>
        /(^|\/)index\.html?$/i.test(p)
      ) ||
      Object.keys(files).find(p =>
        /\.html?$/i.test(p)
      );

  // Resolve relative file paths
  const resolve = (ref, from) => {
    const url = new URL(
      ref,
      "https://project.invalid/" + from
    );

    return url.origin === "https://project.invalid"
      ? decodeURIComponent(url.pathname.slice(1))
      : "";
  };

  // Load local images and fonts
  const asset = (ref, from) => {
    const data = files[resolve(ref, from)];

    return /^data:(image|font)\/[\w.+-]+;base64,[A-Za-z0-9+/=]+$/.test(data)
      ? data
      : "";
  };

  // Process CSS background images and fonts
  const css = path => files[path].replace(
    /url\(\s*["']?([^"')]+?)["']?\s*\)/gi,
    (match, ref) => {
      const data = asset(ref, path);

      return data
        ? 'url("' + data + '")'
        : match;
    }
  ).replace(/<\/style/gi, "<\\/style");

  // Read HTML content
  let html = files[page] || "<main>CSS preview</main>";

  // Process HTML images
  html = html.replace(
    /\b(src|poster)\s*=\s*["']([^"']+)["']/gi,
    (match, attr, ref) => {
      const data = asset(ref, page);

      return data
        ? attr + '="' + data + '"'
        : match;
    }
  );

  // Connect external CSS files
  const linked = new Set();

  html = html.replace(
    /<link\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi,
    (tag, ref) => {
      const path = resolve(ref, page);

      if (
        !/\.css$/i.test(path) ||
        !Object.hasOwn(files, path)
      ) {
        return tag;
      }

      linked.add(path);

      return "<style>" + css(path) + "</style>";
    }
  );

  // Connect local JavaScript files
  html = html.replace(
    /<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (tag, before, ref, after) => {
      const path = resolve(ref, page);

      if (
        !/\.m?js$/i.test(path) ||
        !Object.hasOwn(files, path)
      ) {
        return tag;
      }

      return (
        "<script" +
        before +
        after +
        ">" +
        files[path].replace(/<\/script/gi, "<\\/script") +
        "</script>"
      );
    }
  );

  // Include the selected CSS file if needed
  const extra =
    language === "CSS" && !linked.has(active)
      ? "<style>" + css(active) + "</style>"
      : "";

  // Restrict preview access to local resources
  const policy = `
    <meta
      http-equiv="Content-Security-Policy"
      content="
        default-src 'none';
        img-src data:;
        font-src data:;
        style-src 'unsafe-inline';
        script-src 'unsafe-inline';
        base-uri 'none';
        form-action 'none'
      "
    >
  `;

  return "<!doctype html>" + policy + html + extra;
}