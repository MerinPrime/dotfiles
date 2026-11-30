#!/usr/bin/env bash
set -euo pipefail

TASKS_ROOT="/data/diary/Задачи"
TODO_DIR="${TASKS_ROOT}/Не сделано"
DONE_DIR="${TASKS_ROOT}/Сделано"
ARCHIVE_DIR="${TASKS_ROOT}/Архив"

mkdir -p "${TODO_DIR}" "${DONE_DIR}" "${ARCHIVE_DIR}"

cutoff_date="$(date -d '7 days ago' +%Y-%m-%d)"

shopt -s nullglob
for date_path in "${DONE_DIR}"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]; do
  [[ -d "${date_path}" ]] || continue
  dir_date="$(basename "${date_path}")"

  # Archive folders strictly older than 7 days
  if [[ "${dir_date}" < "${cutoff_date}" ]]; then
    target_date_dir="${ARCHIVE_DIR}/${dir_date}"
    mkdir -p "${target_date_dir}"

    for item in "${date_path}"/* "${date_path}"/.*; do
      base="$(basename "${item}")"
      [[ "${base}" == "." || "${base}" == ".." ]] && continue
      [[ -e "${item}" ]] || continue

      dest="${target_date_dir}/${base}"
      if [[ -e "${dest}" ]]; then
        stem="${base%.md}"
        ext=""
        [[ "${base}" == *.md ]] && ext=".md"
        idx=2
        while [[ -e "${target_date_dir}/${stem} (${idx})${ext}" ]]; do
          ((idx++))
        done
        dest="${target_date_dir}/${stem} (${idx})${ext}"
      fi
      mv "${item}" "${dest}"
    done

    rmdir "${date_path}" 2>/dev/null || true
  fi
done
