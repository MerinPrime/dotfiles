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
                    FloatBorder = { fg = colors.surface2, bg = "NONE" },
                    NvimTreeNormal = { bg = "NONE" },
                    NvimTreeWinSeparator = { fg = colors.surface1, bg = "NONE" },
                    LineNr = { bg = "NONE" },
                    SignColumn = { bg = "NONE" },
                    TelescopeNormal = { bg = "NONE" },
                    TelescopeBorder = { fg = colors.surface2, bg = "NONE" },
                }
            end
        })
        vim.cmd.colorscheme("catppuccin")
    end,
}
