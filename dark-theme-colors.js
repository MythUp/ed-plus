(function (root) {
  "use strict";

  const darkSurface = { r: 17, g: 23, b: 34, a: 1 };
  const lightText = { r: 237, g: 240, b: 247, a: 1 };
  const minimumContrast = 4.6;

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function parseColor(value) {
    if (typeof value !== "string") {
      return null;
    }

    const color = value.trim().toLowerCase();
    if (color === "transparent") {
      return { r: 0, g: 0, b: 0, a: 0 };
    }

    const hex = color.match(/^#([0-9a-f]{3,8})$/i);
    if (hex) {
      let digits = hex[1];
      if (digits.length === 3 || digits.length === 4) {
        digits = digits.split("").map(function (digit) {
          return digit + digit;
        }).join("");
      }
      if (digits.length !== 6 && digits.length !== 8) {
        return null;
      }
      return {
        r: parseInt(digits.slice(0, 2), 16),
        g: parseInt(digits.slice(2, 4), 16),
        b: parseInt(digits.slice(4, 6), 16),
        a: digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1
      };
    }

    const rgb = color.match(/^rgba?\((.*)\)$/);
    if (!rgb) {
      return null;
    }
    const components = rgb[1]
      .replace(/\s*\/\s*/, " ")
      .replace(/,/g, " ")
      .trim()
      .split(/\s+/);
    if (components.length < 3 || components.length > 4) {
      return null;
    }

    function parseComponent(component, isAlpha) {
      const percentage = component.endsWith("%");
      const number = Number.parseFloat(component);
      if (!Number.isFinite(number)) {
        return null;
      }
      if (isAlpha) {
        return clamp(percentage ? number / 100 : number, 0, 1);
      }
      return clamp(percentage ? number * 2.55 : number, 0, 255);
    }

    const channels = components.slice(0, 3).map(function (component) {
      return parseComponent(component, false);
    });
    const alpha = components.length === 4 ? parseComponent(components[3], true) : 1;
    if (channels.includes(null) || alpha === null) {
      return null;
    }
    return { r: channels[0], g: channels[1], b: channels[2], a: alpha };
  }

  function composite(foreground, background) {
    const alpha = foreground.a;
    return {
      r: foreground.r * alpha + background.r * (1 - alpha),
      g: foreground.g * alpha + background.g * (1 - alpha),
      b: foreground.b * alpha + background.b * (1 - alpha),
      a: 1
    };
  }

  function relativeLuminance(color) {
    function linearize(channel) {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : Math.pow((normalized + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * linearize(color.r) +
      0.7152 * linearize(color.g) +
      0.0722 * linearize(color.b);
  }

  function contrastRatio(firstValue, secondValue) {
    const first = typeof firstValue === "string" ? parseColor(firstValue) : firstValue;
    const second = typeof secondValue === "string" ? parseColor(secondValue) : secondValue;
    if (!first || !second) {
      return null;
    }
    const background = composite(second, darkSurface);
    const foreground = composite(first, background);
    const firstLuminance = relativeLuminance(foreground);
    const secondLuminance = relativeLuminance(background);
    return (Math.max(firstLuminance, secondLuminance) + 0.05) /
      (Math.min(firstLuminance, secondLuminance) + 0.05);
  }

  function toHsl(color) {
    const red = color.r / 255;
    const green = color.g / 255;
    const blue = color.b / 255;
    const maximum = Math.max(red, green, blue);
    const minimum = Math.min(red, green, blue);
    const delta = maximum - minimum;
    const lightness = (maximum + minimum) / 2;
    let hue = 0;
    let saturation = 0;

    if (delta !== 0) {
      saturation = delta / (1 - Math.abs(2 * lightness - 1));
      if (maximum === red) {
        hue = 60 * (((green - blue) / delta) % 6);
      } else if (maximum === green) {
        hue = 60 * ((blue - red) / delta + 2);
      } else {
        hue = 60 * ((red - green) / delta + 4);
      }
    }

    return { h: (hue + 360) % 360, s: saturation, l: lightness };
  }

  function fromHsl(hsl) {
    const chroma = hsl.s * Math.min(hsl.l, 1 - hsl.l);
    function channel(offset) {
      const hue = (offset + hsl.h / 30) % 12;
      return hsl.l - chroma * Math.max(-1, Math.min(hue - 3, 9 - hue, 1));
    }
    return {
      r: channel(0) * 255,
      g: channel(8) * 255,
      b: channel(4) * 255,
      a: 1
    };
  }

  function adjustBackgroundForDarkTheme(value) {
    const parsed = typeof value === "string" ? parseColor(value) : value;
    if (!parsed) {
      return null;
    }
    const background = composite(parsed, darkSurface);
    if (contrastRatio(lightText, background) >= minimumContrast) {
      return background;
    }

    const hsl = toHsl(background);
    let minimum = 0;
    let maximum = hsl.l;
    for (let iteration = 0; iteration < 24; iteration += 1) {
      const lightness = (minimum + maximum) / 2;
      const candidate = fromHsl({ h: hsl.h, s: hsl.s, l: lightness });
      if (contrastRatio(lightText, candidate) >= minimumContrast) {
        minimum = lightness;
      } else {
        maximum = lightness;
      }
    }
    return fromHsl({ h: hsl.h, s: hsl.s, l: minimum });
  }

  function adjustTextForDarkTheme(value, backgroundValue) {
    const parsedText = typeof value === "string" ? parseColor(value) : value;
    const parsedBackground = typeof backgroundValue === "string"
      ? parseColor(backgroundValue)
      : backgroundValue;
    if (!parsedText || !parsedBackground) {
      return null;
    }
    const background = composite(parsedBackground, darkSurface);
    const text = composite(parsedText, background);
    if (contrastRatio(text, background) >= minimumContrast) {
      return text;
    }

    const hsl = toHsl(text);
    let minimum = hsl.l;
    let maximum = 1;
    for (let iteration = 0; iteration < 24; iteration += 1) {
      const lightness = (minimum + maximum) / 2;
      const candidate = fromHsl({ h: hsl.h, s: hsl.s, l: lightness });
      if (contrastRatio(candidate, background) >= minimumContrast) {
        maximum = lightness;
      } else {
        minimum = lightness;
      }
    }
    const adjusted = fromHsl({ h: hsl.h, s: hsl.s, l: maximum });
    return contrastRatio(adjusted, background) >= minimumContrast ? adjusted : lightText;
  }

  function toCss(color) {
    return "rgb(" + Math.round(color.r) + ", " +
      Math.round(color.g) + ", " + Math.round(color.b) + ")";
  }

  const api = {
    parseColor: parseColor,
    contrastRatio: contrastRatio,
    adjustBackgroundForDarkTheme: adjustBackgroundForDarkTheme,
    adjustTextForDarkTheme: adjustTextForDarkTheme,
    toCss: toCss
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.EdPlusDarkThemeColors = api;
  }
})(globalThis);
