return {
    "mikavilpas/yazi.nvim",
    event = "VeryLazy",
    keys = {
        {
            "<leader>-",
            function()
                require('yazi').yazi()
            end,
            desc = "Open Yazi (Focus On File)",
        },
        {
            "<leader>cw",
            function()
                require('yazi').yazi(nil, vim.fn.getcwd())
            end,
            desc = "Open Yazi (Project Root)",
        },
    },
    opts = {
        open_for_directories = false,
        keymaps = {
            show_help = "<f1>",
        },
    },
}
