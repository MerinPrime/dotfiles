return {
    "catppuccin/nvim",
    name = "catppuccin",
    priority = 1000,
    config = function()
        require("catppuccin").setup({
            flavour = "mocha",
            transparent_background = true,
            color_overrides = {
                mocha = {
                    base = "#0e0e11",
                    mantle = "#0a0a0d",
                    crust = "#070709",
                    surface0 = "#18161b",
                    surface1 = "#26171c",
                    surface2 = "#351b23",
                    text = "#dfd1d4",
                },
            },

            integrations = {
                cmp = true,
                gitsigns = true,
                nvimtree = true,
                treesitter = true,
                telescope = { enabled = true },
                indent_blankline = { enabled = true, colored_indent_levels = false },
            },

            custom_highlights = function(colors)
                return {
                    Normal = { bg = "NONE" },
                    NormalFloat = { bg = "NONE" },
                    FloatBorder = { fg = "#5c0f1c", bg = "NONE" },
                    NvimTreeNormal = { bg = "NONE" },
                    NvimTreeWinSeparator = { fg = "#351b23", bg = "NONE" },
                    LineNr = { bg = "NONE" },
                    CursorLineNr = { fg = "#ff5d62", bg = "NONE" },
                    Visual = { bg = "#3b1821" },
                    SignColumn = { bg = "NONE" },
                    TelescopeNormal = { bg = "NONE" },
                    TelescopeBorder = { fg = "#5c0f1c", bg = "NONE" },
                }
            end
        })
        vim.cmd.colorscheme("catppuccin")
    end,
}
