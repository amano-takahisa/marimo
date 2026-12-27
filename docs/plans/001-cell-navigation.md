# 001 セル番号・名前・ジャンプ

`personal` で T1〜T6 を実装・統合確認済み。開始時に `origin/feature/cell-number-display` とフロントエンドの差分がないことを確認。Orca の OMP ワーカー（`opencode-go/deepseek-v4.1-flash`、run_8fdd62a6fa21）に順次委譲した。

### 検証結果

- 親が関連 67 ファイル 771 テスト、フロントエンド型検査、Vite 本番ビルド、git diff --check の成功を確認。502 セルでコード編集時の位置再計算 0 回、移動時 1 回。T4 は検索直後の選択を ID に固定する修正を含む。
- Python は依存解決が失敗したため既存環境で uv run --no-sync を使用。test_codegen.py は 160 件成功、Python 3.15 が必要な 2 件はスキップ。
- Chromium と Google Chrome で各 E2E 2 件成功。cell-25 (kxmfpa) を検索とエラーから開き、改名・移動・保存・再読込後に cell-24 (renamed_cell) と生成された def renamed_cell を確認。一括命名は def 2 行だけが変わり、Undo 1 回で保存内容が元に戻った。
- make check は未通過。Turbo の pnpm 起動エラーは一時ラッパーで回避。Python 検査で Ruff の指摘が 15 件残り、mypy と pixi は実行環境の PATH から起動できなかった。自動修正は実行前の差分に復元。test_codegen.py の noqa 指摘は HEAD でも再現。

## 目的と合意事項

エラーの cell-25 から画面の該当箇所へ移動でき、Coding Agent に渡した名前で保存済み .py のセルを特定できるようにする。

- 現在位置は setup を含む文書順で 0 始まり。setup は存在するときだけ cell-0 で、名前は setup 固定。通常セルは並べ替えで番号だけ変わる。
- 新規の通常セルにはローカル生成のランダムな英小文字6文字（例 kxmfpa）を付ける。既存の無名セルは明示的な一括操作で命名する。手動名を尊重する。
- 編集画面の左に番号と名前を上下2行で常時表示。番号クリックで名前だけコピー。名前クリックでインライン編集、Enter 確定、Esc 取消。
- コマンドパレットから番号・名前で検索。結果にはコード先頭行も表示。エラーパネルとセル参照リンクは cell-25 (kxmfpa) のように併記し、クリックで移動。
- 対象外は専用サイドバー、CLI と Python traceback の書式変更、公開画面への新規表示、Markdown 出力、外部 AI 連携、上流への PR。

## レビュー結果と実装上の前提

- 高優先。frontend/src/components/editor/notebook-cell.tsx の setup 分岐（283行付近）が番号表示を迂回する。actions.ts の addSetupCellAtom は先頭に挿入するため、現状の最初の表示番号は setup があると cell-1。
- 高優先。frontend/src/core/errors/error-entries.ts と components/editor/links/cell-link.tsx は displayCellName で名前か番号の片方を表示する。全セルに命名するとエラーから番号が消える。AI コンテキスト等も同じ関数を使うため、表示用の併記と保存用の名前を分ける。
- 中優先。notebook-cell.tsx の CellNumber は全セルが indexOf を呼ぶため全件更新時に O(n²)。columns/cell-column.tsx は両側の余白を拡大。短いセル、狭い画面、複数列での重なりを実測する。現行差分に専用テストはない。
- 以下の細部は実装時の仮定。文書上の cellId を移動先のキーとし、番号は保存しない。既存の _ と __ は「未命名」と表示し、コピー操作は無効、改名は可能。空欄の確定は元の名前を保持。未命名のエラー表示は cell-25 のみ。名前の変更後は新名が Agent への参照になる。
- 自動命名の対象はエディタで新規作成する通常の @app.cell。setup、scratch、トップレベルの定義、復元・読込は除く。外部で直接追加された def _ は既存無名として扱う。保存時のトップレベル変換で名前が失われる場合は、既存の変換規則と再現例を報告し、意味を変える変更は親に相談する。

## 実装順と受け入れ条件

パスは特記を除き frontend/src/ 以下。各タスクで関連する既存テストを拡張する。

### T1 位置と表示名の共有（依存なし）

- [x] core/cells/cells.ts の cellIdsAtom から文書順が変わったときだけ ID → 番号の対応を一度計算。既存の keyed selector と購読解除の規約を利用。core/cells/names.ts に併記用の純粋関数を用意。位置不明時に cell--1 を出さない。
- [x] setup 有無、挿入、削除、列間移動、折りたたみで検証。非表示でも番号を詰めない。多数セルで順序計算の回数を測り、コード編集だけでは全件再計算しない。

### T2 自動命名と一括操作（T1 後）

- [x] core/cells/actions.ts の新規作成・分割・複製・貼付と core/notebook/document/{state,draft}.ts の作成経路を追跡。生成はユーザー操作の確定時に一度だけ行い、確定名を編集トランザクションに渡す。再生・リトライ・Undo/Redo で再抽選しない。複製には別名、移動には元の名前を使う。
- [x] 既存の名前検証を再利用し、Python キーワード、予約名、同一文書・同一バッチ中の衝突を除外。自動名は再抽選し常に ^[a-z]{6}$ を満たす。衝突を強制したテストを用意。既存の6文字の手動名も保護する。
- [x] components/editor/actions/useNotebookActions.tsx に Assign names to unnamed cells を追加。対象は通常の無名セルのみ。1操作で Undo 可能、再実行は差分なし。開く、実行する、通常保存するだけでは既存セルを命名しない。
- [x] marimo/_ast/{codegen,parse,toplevel}.py の既存経路で保存・再読込を検証。通常セルは def kxmfpa(...) として検索可能。新規作成、明示的な一括命名、改名、並べ替えでコード本体・依存関係・実行結果を保つ。setup、手動名、トップレベル定義を含む既存ノートも確認。

保存時の既存仕様は維持。kxmfpa の本体が def helper または class Thing のみでトップレベル定義に変換される場合、再読込時は helper または Thing になり、元のセル名は残らない。

### T3 左側の表示・改名・コピー（T1、T2 後）

- [x] components/editor/notebook-cell.tsx の通常セルと SetupCellComponent で表示を共有。columns/cell-column.tsx の左余白を調整。長い名前は省略して全文を確認可能にする。空セルや1行セルでも隣のセル・操作ボタンに重ならない。プレゼンテーション・印刷では隠す。
- [x] components/editor/actions/name-cell-input.tsx と useCellActionButton.tsx の検証・tx.setName を再利用。Esc 後の blur による誤確定を防ぐ。setup は改名不可。既存メニューと相互反映。番号はキーボードでも操作できるボタンにし、コピーの成否を通知。コピー内容は kxmfpa のみ。

### T4 ジャンプ（T1、T2 後）

- [x] components/editor/controls/command-palette.tsx と既存のノートブック操作に Go to cell を追加。既存パレットから開く検索モードを想定。25 と cell-25 は完全一致を優先、名前は部分一致。空欄は文書順。各行に番号・名前・先頭行を表示。上下キー、Enter、クリック、Esc、該当なしを検証。
- [x] components/editor/links/cell-link.tsx の CellLinkAnchor と同じ展開・スクロール・フォーカス経路を使う。パレット終了時のフォーカス復元で移動が取り消されないこと。折りたたみ、列間移動、検索中の削除・改名・並べ替えでも別セルに飛ばないこと。

### T5 エラーとリンク（T1、T4 後）

- [x] core/errors/error-entries.ts、components/editor/chrome/panels/error-panel.tsx、components/editor/links/cell-link.tsx と呼び出し元を確認。名前付き・未命名・setup でラベルと移動先を検証。既存のカスタムラベルと AI 向けの名前を保つ。
- [x] エラーを起こしたセルを移動・改名し、表示が現在位置と名前に追従すること。リンクから同一セルへ移動できること。削除後に古い番号で別セルへ飛ばないこと。

### T6 統合確認（T1〜T5 後）

- [x] 合成ノートで setup と通常セルを合わせて26個以上用意。cell-25 にエラーを起こし、検索とエラーリンクの両経路、名前コピー、改名、移動、保存・再読込、生成された .py を確認。未命名を含む既存ファイルで一括操作前後の差分と Undo を確認。
- [x] frontend/e2e-tests/README.md に従い cell-navigation.spec.ts を追加。親が差分、テスト、本番ビルド、Chrome 上の操作を独立に再確認。NixOS では起動前に ~/.omp/agent/BROWSER.md を読む。

## 検証と委譲

リポジトリルートで Node と pnpm は package.json に合わせる。Python は uv。変更したテストファイルも指定して実行する。

```bash
pnpm install --frozen-lockfile
make fe
make py
pnpm --filter @marimo-team/frontend test --run src/core/cells src/components/editor/actions src/components/editor/links src/core/errors
make fe-typecheck
uv run --python 3.13 --group test pytest tests/_ast/test_codegen.py
pnpm --dir frontend playwright test e2e-tests/cell-navigation.spec.ts
make check
git diff --check
```

make check は自動修正を行うため開始時の差分を記録し、範囲外の修正を混入させない。失敗は原因と未確認範囲を記録する。

実装時は delegate-implementation の親が Orca と OMP の利用可否、指定された DeepSeek のモデル ID を確認する。T1 から順に同時書き込みを避けて委譲し、各回の変更パス・実行結果・不確実性を受け取る。計画の更新は親が行う。コミット、push、PR は別途指示を受けた場合のみ行う。
