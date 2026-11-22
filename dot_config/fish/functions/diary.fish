function diary --description "Интерактивный помощник для Obsidian базы /data/diary через agy"
    set -l diary_dir "/data/diary"
    set -l prompt_file "$diary_dir/90. Шаблоны/Системный промпт ассистента.md"

    # Считываем системный промпт из шаблона, если файл существует
    set -l system_prompt ""
    if test -f "$prompt_file"
        set system_prompt (cat "$prompt_file" | string collect)
    else
        set system_prompt "Ты персональный ассистент для базы заметок Obsidian в $diary_dir. Используй шаблоны из $diary_dir/90. Шаблоны/."
    end

    if test (count $argv) -gt 0
        set -l user_query (string join " " $argv)
        agy --add-dir $diary_dir -i "$system_prompt

---
Запрос пользователя: $user_query"
    else
        agy --add-dir $diary_dir -i "$system_prompt

---
Привет! Какую заметку хочешь добавить или обновить в базе?"
    end
end
