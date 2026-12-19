
import * as prettier from "prettier/standalone";
import * as babel from "prettier/plugins/babel";
import * as estree from "prettier/plugins/estree";
import * as html from "prettier/plugins/html";
import * as postcss from "prettier/plugins/postcss";

const parsers = {
  JavaScript: "babel",
  "React JSX": "babel",
  HTML: "html",
  CSS: "css",
  JSON: "json"
};

export async function formatCode(code, language) {
  const parser = parsers[language];

  if (!parser) {
    throw new Error(
      `Formatting is not supported for ${language} yet.`
    );
  }

  return await prettier.format(code, {
    parser,
    plugins: [babel, estree, html, postcss],
    tabWidth: 2,
    useTabs: false,
    semi: true,
    singleQuote: false,
    printWidth: 80
  });
}
