function take
    if test (count $argv) -eq 0
        return
    end
    mkdir -p -- $argv[1] && cd -- $argv[1]
end

function pkg-audit
    set -l pkg_file "$HOME/.local/share/chezmoi/packages.txt"
    
    set -l tracked (grep -vE '^\s*#|^\s*$' $pkg_file | sort -u)
    set -l installed (pacman -Qqe | sort -u)

    echo "=== NEW PACKAGES ==="
    set -l unmanaged
    for pkg in $installed
        if not contains $pkg $tracked
            set -a unmanaged $pkg
            echo -s (set_color red) " + " $pkg (set_color normal)
        end
    end

    echo ""
    echo "=== NOT INSTALLED ==="
    for pkg in $tracked
        if not contains $pkg $installed
            echo -s (set_color green) " - " $pkg (set_color normal)
        end
    end
end

alias lg="lazygit"

alias v="nvim"
alias vd="nvim ."

alias cr="cargo run --release"
alias crd="cargo build"
alias cbr="cargo build --release"

alias yay="paru"

