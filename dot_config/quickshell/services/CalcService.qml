pragma Singleton
import QtQuick

QtObject {
    id: root

    function formatExpression(expr) {
        const formatted = expr
            .trim()
            .replace(/×/g, "*")
            .replace(/÷/g, "/")
            .replace(/\s*([\+\-\*\/^%])\s*/g, " $1 ")
            .replace(/\s+/g, " ")
            .replace(/\(\s+/g, "(")
            .replace(/\s+\)/g, ")")
            .replace(/([\+\-\*\/^%])\s+\-\s*(\d)/g, "$1 -$2")
            .replace(/^(\s*)\-\s*(\d)/, "$1-$2");
        return formatted.trim();
    }

    function formatNumber(num) {
        if (!isFinite(num)) return String(num);
        const abs = Math.abs(num);
        if (abs >= 1e15 || (abs > 0 && abs < 1e-6)) {
            return num.toExponential(4);
        }
        const parts = Number(num.toFixed(8)).toString().split(".");
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        return parts.join(".");
    }

    function evaluateMath(expr) {
        const raw = (expr || "").trim();
        if (!raw || raw.length < 2) return null;

        let cleaned = raw.replace(/×/g, "*").replace(/÷/g, "/");
        cleaned = cleaned.replace(/(\d)\s*[xX]\s*(\d)/g, "$1 * $2");
        cleaned = cleaned.replace(/\^/g, "**");

        if (!/[\+\-\*/%\^]|sqrt|abs|sin|cos|tan|log|pi|e/i.test(cleaned)) {
            return null;
        }

        const testStr = cleaned.replace(/(\d+(?:\.\d+)?)[eE][+-]?\d+/g, "$1").replace(/\b(sqrt|abs|sin|cos|tan|log|pi|e)\b/gi, "");
        if (/[a-zA-Z_\$]/.test(testStr)) {
            return null;
        }

        const evalExpr = cleaned.replace(
            /\b(sqrt|abs|sin|cos|tan|log|pi|e)\b/gi,
            (m) => {
                const lower = m.toLowerCase();
                if (lower === "pi") return "Math.PI";
                if (lower === "e") return "Math.E";
                return "Math." + lower;
            }
        );

        try {
            const fn = new Function('"use strict"; return (' + evalExpr + ")");
            const result = fn();
            if (typeof result === "number" && !isNaN(result) && isFinite(result)) {
                const rawRounded = Number(result.toFixed(8));
                return {
                    formattedExpression: formatExpression(raw),
                    formattedResult: formatNumber(result),
                    rawResult: String(rawRounded)
                };
            }
        } catch (e) {
            return null;
        }
        return null;
    }
}
