# 視線解析（gaze-direction-analyzer）

顔が映った動画から、**頭に対する眼の向き**を「前」（正面）と8方向で推定するアプリです。Google Chromeで開くだけで使えます。動画はパソコンの中だけで処理し、外部に送信しません。

**研究用の試作です。推定の精度は十分に検証していません。** 推定は外れることがあるので、必ず元の映像と見比べてください。

*A browser app that estimates eye direction relative to the head (front and eight directions) from a face video. All processing stays on your computer. This is a research prototype whose accuracy has not been fully validated. The interface and documentation are in Japanese.*

**アプリを使う方へ**　[最新版のダウンロード](https://github.com/yuhkis/gaze-direction-analyzer/releases/latest)で「Assets」の `gaze-direction-analyzer-0.9.4-docs.1.zip` を選んでください。説明書と記録用紙のPDFが入っています。

**コードを改良する方へ**　配布ZIPでもコードを編集できます。テストを実行する場合は、同じページの「Source code」からソースコード一式を取得するか、このリポジトリをクローンしてください。

## できること

- 動画全体を、決めた間隔（ミリ秒またはフレーム）で調べ、前と8方向の割合と、時間ごとの変化を表示する
- 「前」とみなす範囲と、8方向の境界の角度を変える
- 閉眼候補を抽出し、方向の集計から除く
- 視線がほぼ同じ所にとどまった区間（注視）を推定する（任意）
- 測定値と使った設定をCSVに保存する
- 結果を[ELAN](https://archive.mpi.nl/tla/elan)に読み込み、人が付けた注釈と見比べる

## 分からないこと

- 見ている物や場所は分かりません。測るのは、頭に対する眼の向きです。
- 眼球の回転角（度）は求めません。値は、目の幅を100%とした虹彩中心のずれです。
- 医療や診断、人の能力や心理状態の判定を目的としたものではありません。

## 使い方

1. 上記の配布ZIPを保存し、**展開する**。
2. 展開したフォルダの `review.html` をGoogle Chromeで開く（WindowsはMicrosoft Edgeでも可）。
3. ［動画を開く］で、1人だけが映っている動画を選び、［元動画の左右反転］を指定する。
4. 正面を見ていて眼が開いている場面で、［「前」として登録］を押す。
5. ［解析する］を押し、結果を映像と見比べる。
6. ［CSVを保存］を押す。保存せずに閉じると、結果は残りません。

インターネット接続は、ZIPを保存するときだけ必要です。詳しい手順は、ZIPに入っている「はじめにお読みください.pdf」にあります。

動作を確認した環境は、macOSのChromeと、Windows 11のChrome・Edgeです。SafariとFirefoxは確認していません。

## 計算方法とCSV

- [計算方法](docs/method.md)：基準点、方向の判定、閉眼候補、注視、フレームの特定
- [CSVの列](docs/csv.md)：保存されるファイルと、すべての列の意味

計算方法の版は `provenance.js` の `algorithmVersion`（現在 1.0.0）、アプリの版は `app.js` の `analysisVersion` です。どちらもCSVに記録します。

## 限界

- 頭が左右や上下に回ると、眼を動かさなくても値が変わります。この影響は方向の判定では補正しません。
- 下を見ているときや目を細めたときは、閉眼候補になることがあります。
- 顔を検出できないとき、複数の顔を検出したとき、必要な特徴点を取得できないときなどは「保留」になります。複数の人が映っていても顔を1つしか検出しないことや、眼が隠れていても誤って方向を判定することがあります。
- 同じ動画でも、パソコンの機種によって値がわずかに変わります。比べる動画は、同じ種類のパソコンで解析してください。
- 半径8%などの初期値は、仮の値です。

## 改良する

コードを自由に改良して試せます。

1. 画面は `review.html` と各CSS、計算は `detector.js`（特徴点と座標）、`angles.js`（方向の境界）、`blink.js`（閉眼候補、注視、集計）、`frames.js`（フレームの特定）にあります。ビルドは不要です。ファイルを書き換え、`review.html` を開き直すと反映されます。
2. 改良したら、`app.js` の `analysisVersion` を変更してください（例：`0.9.4-A01`）。同じ動画・設定で解析結果が変わる場合は、`provenance.js` の `algorithmVersion` も変更してください。CSVの「解析版」と「解析アルゴリズム版」で元の版と区別できます。
3. ソースコード一式のあるフォルダで、Node.js 22以降の `node --test` を実行すると、合成データで計算を確かめられます。配布ZIPにはテストが含まれていません。

不具合の報告や質問は、[Issues](https://github.com/yuhkis/gaze-direction-analyzer/issues)にお寄せください。**顔が映った動画や画像、測定結果は、投稿しないでください。** Issuesは誰でも読めます。

## 動画の扱い

動画に映っている人には肖像権があります。本人の許可なく、動画を公開したり、ほかの人に渡したりしないでください。測定結果も同じように扱ってください。動画のファイル名はCSVにも記録されるため、氏名を入れないでください。

## ライセンス

アプリ本体は[MITライセンス](LICENSE.txt)です。無保証です。

配るときや公開するときは、`LICENSE.txt` と `THIRD_PARTY_NOTICES.txt`、`lib` フォルダの中のライセンスを一緒に入れてください。同梱しているMediaPipe、Face Landmarkerのモデル、Mediabunny、@noble/hashesは、それぞれのライセンスに従います。種類と入手先は[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)にあります。
