# ER-діаграма

До [`spec.md`](../spec.md), розділ 4.

```mermaid
erDiagram
  USER ||--o{ REVIEW : пише
  TITLE ||--o{ REVIEW : має
  TITLE }o--o{ GENRE : має
  TITLE ||--o| REVIEW_TITLE : "копія в reviews"
  REVIEW ||--o{ ASPECT_RATING : містить
  ASPECT ||--o{ ASPECT_RATING : оцінюється
```
