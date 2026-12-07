import { describe, expect, it, vi } from "vitest";
import {
  shortenFolderPath,
  topFolderLabel,
  type MeasureText,
} from "../../../src/notes/folder-path.ts";

const graphemeSegmenter = new Intl.Segmenter(undefined, {
  granularity: "grapheme",
});

/** Counts extended grapheme clusters: one unit per user-perceived character. */
const byGrapheme: MeasureText = (text) =>
  Array.from(graphemeSegmenter.segment(text)).length;

/** Proportional mock widths in pixels, wider for CJK and capitals than `i`/`/`. */
const proportional: MeasureText = (text) => {
  let width = 0;
  for (const { segment } of graphemeSegmenter.segment(text)) {
    if (segment === "/") width += 5;
    else if (segment === " ") width += 4;
    else if (segment === "i" || segment === "l" || segment === "t") width += 4;
    else if (segment === "…") width += 10;
    else if (segment === "M" || segment === "W") width += 12;
    else if (/[\u3000-\u9fff\uac00-\ud7af]/u.test(segment)) width += 14;
    else width += 8;
  }
  return width;
};

describe("shortenFolderPath", () => {
  describe("root folder", () => {
    it.each(["", "/", "//", "///"])(
      "shows the top folder label for %j with isTop set",
      (root) => {
        expect(shortenFolderPath(root, 40, byGrapheme)).toEqual({
          text: topFolderLabel,
          full: topFolderLabel,
          isTop: true,
          shortened: false,
        });
      },
    );

    it("distinguishes the vault root from a folder literally named Top folder", () => {
      expect(shortenFolderPath(topFolderLabel, 40, byGrapheme)).toEqual({
        text: topFolderLabel,
        full: topFolderLabel,
        isTop: false,
        shortened: false,
      });
    });

    it("truncates the top folder label when the line is narrower than it", () => {
      expect(shortenFolderPath("", 6, byGrapheme)).toEqual({
        text: "Top f…",
        full: topFolderLabel,
        isTop: true,
        shortened: true,
      });
      // Trailing space before the ellipsis is trimmed.
      expect(shortenFolderPath("", 5, byGrapheme)).toEqual({
        text: "Top…",
        full: topFolderLabel,
        isTop: true,
        shortened: true,
      });
      expect(shortenFolderPath("/", 1, byGrapheme)).toEqual({
        text: "…",
        full: topFolderLabel,
        isTop: true,
        shortened: true,
      });
    });
  });

  describe("single folder", () => {
    it("keeps a single folder in full when it fits", () => {
      expect(shortenFolderPath("Scripts", 7, byGrapheme)).toEqual({
        text: "Scripts",
        full: "Scripts",
        isTop: false,
        shortened: false,
      });
    });

    it("truncates a single folder at the end without prepending a slash", () => {
      expect(shortenFolderPath("Motion", 5, byGrapheme)).toEqual({
        text: "Moti…",
        full: "Motion",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("Motion", 2, byGrapheme)).toEqual({
        text: "M…",
        full: "Motion",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("Motion", 1, byGrapheme)).toEqual({
        text: "…",
        full: "Motion",
        isTop: false,
        shortened: true,
      });
    });

    it("handles a one-character folder without appending a redundant ellipsis", () => {
      expect(shortenFolderPath("M", 1, byGrapheme)).toEqual({
        text: "M",
        full: "M",
        isTop: false,
        shortened: false,
      });
      // Proportional: `M` (12px) overflows 10px, `…` (10px) fits.
      expect(shortenFolderPath("M", 10, proportional)).toEqual({
        text: "…",
        full: "M",
        isTop: false,
        shortened: true,
      });
    });

    it("handles a folder literally named with an ellipsis", () => {
      expect(shortenFolderPath("…", 10, proportional)).toEqual({
        text: "…",
        full: "…",
        isTop: false,
        shortened: false,
      });
      expect(shortenFolderPath("…", 0, proportional)).toEqual({
        text: "…",
        full: "…",
        isTop: false,
        shortened: false,
      });
    });

    it("shortens a very long single folder name to the longest fitting prefix", () => {
      const longName = "VeryLongSingleFolderName".repeat(10);
      const result = shortenFolderPath(longName, 20, byGrapheme);
      expect(result).toEqual({
        text: `${longName.slice(0, 19)}…`,
        full: longName,
        isTop: false,
        shortened: true,
      });
      expect(byGrapheme(result.text)).toBe(20);
    });

    it("trims trailing whitespace before the ellipsis", () => {
      expect(shortenFolderPath("Old Verbs", 5, byGrapheme)).toEqual({
        text: "Old…",
        full: "Old Verbs",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("Old Verbs", 6, byGrapheme)).toEqual({
        text: "Old V…",
        full: "Old Verbs",
        isTop: false,
        shortened: true,
      });
      // Leading spaces alone never count as kept text; once a visible letter
      // fits, it is kept.
      expect(shortenFolderPath("   Verbs", 4, byGrapheme)).toEqual({
        text: "…",
        full: "   Verbs",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("   Verbs", 5, byGrapheme)).toEqual({
        text: "   V…",
        full: "   Verbs",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("   ", 2, byGrapheme)).toEqual({
        text: "…",
        full: "   ",
        isTop: false,
        shortened: true,
      });
    });
  });

  describe("nested and deep paths", () => {
    const deep = "Scripts/Nari/Old/Verbs/Motion";

    it("follows the exact progression from #582 and #583 as width shrinks", () => {
      // Full path fits (29 clusters).
      expect(shortenFolderPath(deep, 29, byGrapheme)).toEqual({
        text: "Scripts/Nari/Old/Verbs/Motion",
        full: deep,
        isTop: false,
        shortened: false,
      });
      // Middle folders collapse first: Scripts/…/Motion (16 clusters).
      expect(shortenFolderPath(deep, 28, byGrapheme)).toEqual({
        text: "Scripts/…/Motion",
        full: deep,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(deep, 16, byGrapheme)).toEqual({
        text: "Scripts/…/Motion",
        full: deep,
        isTop: false,
        shortened: true,
      });
      // First folder drops next: …/Motion (8 clusters).
      expect(shortenFolderPath(deep, 15, byGrapheme)).toEqual({
        text: "…/Motion",
        full: deep,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(deep, 8, byGrapheme)).toEqual({
        text: "…/Motion",
        full: deep,
        isTop: false,
        shortened: true,
      });
      // Only then is the deepest folder cut off with an ellipsis.
      expect(shortenFolderPath(deep, 7, byGrapheme)).toEqual({
        text: "…/Moti…",
        full: deep,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(deep, 6, byGrapheme)).toEqual({
        text: "…/Mot…",
        full: deep,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(deep, 4, byGrapheme)).toEqual({
        text: "…/M…",
        full: deep,
        isTop: false,
        shortened: true,
      });
      // Below …/M…, falls back to a single ellipsis rather than …/….
      expect(shortenFolderPath(deep, 3, byGrapheme)).toEqual({
        text: "…",
        full: deep,
        isTop: false,
        shortened: true,
      });
    });

    it("drops the first folder directly for a two-folder path without inserting a middle ellipsis", () => {
      const two = "Scripts/Motion";
      expect(shortenFolderPath(two, 14, byGrapheme)).toEqual({
        text: "Scripts/Motion",
        full: two,
        isTop: false,
        shortened: false,
      });
      expect(shortenFolderPath(two, 13, byGrapheme)).toEqual({
        text: "…/Motion",
        full: two,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(two, 6, byGrapheme)).toEqual({
        text: "…/Mot…",
        full: two,
        isTop: false,
        shortened: true,
      });
    });

    it("collapses the single middle folder of a three-folder path", () => {
      const three = "Scripts/Nari/Motion";
      expect(shortenFolderPath(three, 19, byGrapheme)).toEqual({
        text: three,
        full: three,
        isTop: false,
        shortened: false,
      });
      expect(shortenFolderPath(three, 18, byGrapheme)).toEqual({
        text: "Scripts/…/Motion",
        full: three,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(three, 15, byGrapheme)).toEqual({
        text: "…/Motion",
        full: three,
        isTop: false,
        shortened: true,
      });
    });

    it("skips first/…/last when the first folder alone makes it too wide", () => {
      const path = "VeryLongTopLevelFolder/Middle/A";
      expect(shortenFolderPath(path, 10, byGrapheme)).toEqual({
        text: "…/A",
        full: path,
        isTop: false,
        shortened: true,
      });
      // One-character deepest folder falls back to … rather than …/A….
      expect(shortenFolderPath(path, 2, byGrapheme)).toEqual({
        text: "…",
        full: path,
        isTop: false,
        shortened: true,
      });
    });

    it("continues shortening when a folder is literally named with an ellipsis", () => {
      expect(shortenFolderPath("Scripts/…/Motion", 10, byGrapheme)).toEqual({
        text: "…/Motion",
        full: "Scripts/…/Motion",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("…/Motion", 6, byGrapheme)).toEqual({
        text: "…/Mot…",
        full: "…/Motion",
        isTop: false,
        shortened: true,
      });
    });
  });

  describe("trailing, leading, and repeated slashes", () => {
    it("normalizes slashes for both display and the full tooltip path", () => {
      expect(shortenFolderPath("/Scripts/", 40, byGrapheme)).toEqual({
        text: "Scripts",
        full: "Scripts",
        isTop: false,
        shortened: false,
      });
      expect(
        shortenFolderPath("/Scripts//Nari///Old/Verbs/Motion/", 40, byGrapheme),
      ).toEqual({
        text: "Scripts/Nari/Old/Verbs/Motion",
        full: "Scripts/Nari/Old/Verbs/Motion",
        isTop: false,
        shortened: false,
      });
      expect(
        shortenFolderPath("/Scripts//Nari///Old/Verbs/Motion/", 16, byGrapheme),
      ).toEqual({
        text: "Scripts/…/Motion",
        full: "Scripts/Nari/Old/Verbs/Motion",
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath("//Scripts///Motion//", 10, byGrapheme)).toEqual(
        {
          text: "…/Motion",
          full: "Scripts/Motion",
          isTop: false,
          shortened: true,
        },
      );
    });
  });

  describe("non-Latin scripts and grapheme clusters", () => {
    it("shortens CJK paths and uses proportional widths accurately", () => {
      const path = "文字/古い/動詞/動き";
      expect(shortenFolderPath(path, 200, proportional)).toEqual({
        text: path,
        full: path,
        isTop: false,
        shortened: false,
      });
      // 文字 (28) + / (5) + … (10) + / (5) + 動き (28) = 76px.
      expect(shortenFolderPath(path, 76, proportional)).toEqual({
        text: "文字/…/動き",
        full: path,
        isTop: false,
        shortened: true,
      });
      // … (10) + / (5) + 動き (28) = 43px.
      expect(shortenFolderPath(path, 75, proportional)).toEqual({
        text: "…/動き",
        full: path,
        isTop: false,
        shortened: true,
      });
      // … (10) + / (5) + 動 (14) + … (10) = 39px.
      expect(shortenFolderPath(path, 42, proportional)).toEqual({
        text: "…/動…",
        full: path,
        isTop: false,
        shortened: true,
      });
    });

    it("never splits combining marks, surrogate pairs, or ZWJ emoji sequences", () => {
      // Decomposed accented letters: e + U+0301 stays intact as one cluster.
      const decomposed = "Scripts/cafe\u0301ss";
      expect(shortenFolderPath(decomposed, 7, byGrapheme)).toEqual({
        text: "…/cafe\u0301…",
        full: decomposed,
        isTop: false,
        shortened: true,
      });
      // One cluster narrower drops e + U+0301 together rather than leaving bare e.
      expect(shortenFolderPath(decomposed, 6, byGrapheme)).toEqual({
        text: "…/caf…",
        full: decomposed,
        isTop: false,
        shortened: true,
      });

      // Devanagari vowel signs stay attached to their consonant.
      const devanagari = "लिपि/पुरानी/किताबघर";
      expect(shortenFolderPath(devanagari, 5, byGrapheme)).toEqual({
        text: "…/किता…",
        full: devanagari,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(devanagari, 4, byGrapheme)).toEqual({
        text: "…/कि…",
        full: devanagari,
        isTop: false,
        shortened: true,
      });

      // Astral plane Ugaritic letters (2 UTF-16 code units each) never split.
      const ugaritic = "𐎠𐎡/𐎢𐎣/𐎤𐎥𐎦𐎧";
      expect(shortenFolderPath(ugaritic, 5, byGrapheme)).toEqual({
        text: "…/𐎤𐎥…",
        full: ugaritic,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(ugaritic, 4, byGrapheme)).toEqual({
        text: "…/𐎤…",
        full: ugaritic,
        isTop: false,
        shortened: true,
      });

      // ZWJ family emoji stays intact as one cluster.
      const family = "👨‍👩‍👧";
      const threeFamilies = `${family}${family}${family}`;
      expect(shortenFolderPath(threeFamilies, 2, byGrapheme)).toEqual({
        text: `${family}…`,
        full: threeFamilies,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(threeFamilies, 1, byGrapheme)).toEqual({
        text: "…",
        full: threeFamilies,
        isTop: false,
        shortened: true,
      });
    });
  });

  describe("right-to-left names", () => {
    it("shortens Hebrew paths in logical order, keeping combining marks intact", () => {
      const hebrew = "כתבים/ישן/פעלים/תנועה";
      expect(shortenFolderPath(hebrew, 21, byGrapheme)).toEqual({
        text: hebrew,
        full: hebrew,
        isTop: false,
        shortened: false,
      });
      // כתבים (5) + /…/ (3) + תנועה (5) = 13 clusters.
      expect(shortenFolderPath(hebrew, 13, byGrapheme)).toEqual({
        text: "כתבים/…/תנועה",
        full: hebrew,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(hebrew, 12, byGrapheme)).toEqual({
        text: "…/תנועה",
        full: hebrew,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(hebrew, 7, byGrapheme)).toEqual({
        text: "…/תנועה",
        full: hebrew,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(hebrew, 6, byGrapheme)).toEqual({
        text: "…/תנו…",
        full: hebrew,
        isTop: false,
        shortened: true,
      });

      // Hebrew with niqqud (shin dot + qamats on ש, holam on ו).
      const pointed = "ספרים/שָׁלוֹם";
      expect(shortenFolderPath(pointed, 5, byGrapheme)).toEqual({
        text: "…/שָׁל…",
        full: pointed,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(pointed, 4, byGrapheme)).toEqual({
        text: "…/שָׁ…",
        full: pointed,
        isTop: false,
        shortened: true,
      });
    });

    it("shortens Arabic paths in logical order, keeping harakat attached", () => {
      const arabic = "خطوط/قديم/أفعال/حركة";
      // خطوط (4) + /…/ (3) + حركة (4) = 11 clusters.
      expect(shortenFolderPath(arabic, 11, byGrapheme)).toEqual({
        text: "خطوط/…/حركة",
        full: arabic,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(arabic, 10, byGrapheme)).toEqual({
        text: "…/حركة",
        full: arabic,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(arabic, 6, byGrapheme)).toEqual({
        text: "…/حركة",
        full: arabic,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(arabic, 5, byGrapheme)).toEqual({
        text: "…/حر…",
        full: arabic,
        isTop: false,
        shortened: true,
      });

      // Arabic with harakat: كَ stays together.
      const vocalized = "نصوص/كَتَبَ";
      expect(shortenFolderPath(vocalized, 4, byGrapheme)).toEqual({
        text: "…/كَ…",
        full: vocalized,
        isTop: false,
        shortened: true,
      });
    });

    it("handles mixed Latin and right-to-left segments", () => {
      const mixed = "Scripts/כתבים/Old/תנועה";
      // Scripts (7) + /…/ (3) + תנועה (5) = 15 clusters.
      expect(shortenFolderPath(mixed, 15, byGrapheme)).toEqual({
        text: "Scripts/…/תנועה",
        full: mixed,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(mixed, 14, byGrapheme)).toEqual({
        text: "…/תנועה",
        full: mixed,
        isTop: false,
        shortened: true,
      });
      expect(shortenFolderPath(mixed, 6, byGrapheme)).toEqual({
        text: "…/תנו…",
        full: mixed,
        isTop: false,
        shortened: true,
      });
    });
  });

  describe("injectable measurement and width boundaries", () => {
    it("respects proportional widths across every shortening threshold", () => {
      const path = "Scripts/Nari/Old/Verbs/Motion";
      const fullWidth = proportional(path);
      const collapsedWidth = proportional("Scripts/…/Motion");
      const deepestWidth = proportional("…/Motion");
      const truncatedWidth = proportional("…/Mot…");

      expect(shortenFolderPath(path, fullWidth, proportional).text).toBe(path);
      expect(shortenFolderPath(path, fullWidth - 1, proportional).text).toBe(
        "Scripts/…/Motion",
      );
      expect(shortenFolderPath(path, collapsedWidth, proportional).text).toBe(
        "Scripts/…/Motion",
      );
      expect(
        shortenFolderPath(path, collapsedWidth - 1, proportional).text,
      ).toBe("…/Motion");
      expect(shortenFolderPath(path, deepestWidth, proportional).text).toBe(
        "…/Motion",
      );
      expect(shortenFolderPath(path, truncatedWidth, proportional).text).toBe(
        "…/Mot…",
      );
      expect(
        shortenFolderPath(path, proportional("…/M…") - 1, proportional).text,
      ).toBe("…");
    });

    it("works with a DOM-style scrollWidth measurer returning maxWidth when text fits", () => {
      const clientWidth = 100;
      const scrollMeasure: MeasureText = (text) =>
        Math.max(clientWidth, proportional(text));
      expect(
        shortenFolderPath(
          "Scripts/Nari/Old/Verbs/Motion",
          clientWidth,
          scrollMeasure,
        ),
      ).toEqual({
        text: "…/Motion",
        full: "Scripts/Nari/Old/Verbs/Motion",
        isTop: false,
        shortened: true,
      });
    });

    it("short-circuits infinite, zero, negative, and NaN widths without calling measure", () => {
      const measure = vi.fn(byGrapheme);
      expect(
        shortenFolderPath(
          "Scripts/Nari/Motion",
          Number.POSITIVE_INFINITY,
          measure,
        ),
      ).toEqual({
        text: "Scripts/Nari/Motion",
        full: "Scripts/Nari/Motion",
        isTop: false,
        shortened: false,
      });
      for (const badWidth of [0, -10, Number.NEGATIVE_INFINITY, Number.NaN]) {
        expect(
          shortenFolderPath("Scripts/Nari/Motion", badWidth, measure),
        ).toEqual({
          text: "…",
          full: "Scripts/Nari/Motion",
          isTop: false,
          shortened: true,
        });
      }
      expect(measure).not.toHaveBeenCalled();
    });

    it("falls back safely to an ellipsis if measure returns NaN", () => {
      expect(
        shortenFolderPath("Scripts/Motion", 100, () => Number.NaN),
      ).toEqual({
        text: "…",
        full: "Scripts/Motion",
        isTop: false,
        shortened: true,
      });
    });
  });
});
