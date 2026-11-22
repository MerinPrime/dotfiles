function diary --description "Открыть Antigravity в /data/diary"
    set -l prev_dir (pwd)
    cd /data/diary
    agy $argv
    cd $prev_dir
end
