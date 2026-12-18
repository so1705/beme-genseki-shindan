// 16タイプの基本情報（名前・キャラ・色・原石）
// コード = 動き方(Q/P) + 舞台(E/S) + つながり(C/F) + 判断軸(L/H)
window.BEME_TYPE_META = {
  QECL: { name: '突破コマンダー',       animal: 'ハヤブサ',       gem: 'ルビー',           color: '#E5484D', color2: '#FF8A5B' },
  QECH: { name: '熱気プロデューサー',   animal: 'イルカ',         gem: 'サンストーン',     color: '#FF7A59', color2: '#FFB547' },
  QEFL: { name: '実験ハッカー',         animal: 'キツネ',         gem: 'ファイアオパール', color: '#F08A24', color2: '#FFC94A' },
  QEFH: { name: '自由アーティスト',     animal: 'ネコ',           gem: 'ピンクトルマリン', color: '#E05AA8', color2: '#FF9BC4' },
  QSCL: { name: '現場の司令塔',         animal: '柴犬',           gem: 'シトリン',         color: '#E8A500', color2: '#FFD84D' },
  QSCH: { name: 'おもてなしコンシェルジュ', animal: 'ラッコ',     gem: 'アマゾナイト',     color: '#1FAE8F', color2: '#7FE0C4' },
  QSFL: { name: '瞬速スペシャリスト',   animal: 'カワセミ',       gem: 'アパタイト',       color: '#1597C9', color2: '#5FD3E8' },
  QSFH: { name: 'お助けレスキュー',     animal: 'ウサギ',         gem: 'ローズクォーツ',   color: '#EB7CA6', color2: '#FFC0D6' },
  PECL: { name: '戦略アーキテクト',     animal: 'オオカミ',       gem: 'タンザナイト',     color: '#4F5BD5', color2: '#8A7BFF' },
  PECH: { name: '共創ナビゲーター',     animal: 'ゾウ',           gem: 'アメジスト',       color: '#8E6BDB', color2: '#C7A6FF' },
  PEFL: { name: '深掘りリサーチャー',   animal: 'フクロウ',       gem: 'サファイア',       color: '#2F6FDB', color2: '#6AA8FF' },
  PEFH: { name: 'ビジョン・デザイナー', animal: 'ユキヒョウ',     gem: 'アクアマリン',     color: '#2FA9D6', color2: '#9BE3F5' },
  PSCL: { name: '仕組みビルダー',       animal: 'ビーバー',       gem: 'アンバー',         color: '#B9762F', color2: '#E8B062' },
  PSCH: { name: 'ぬくもりコーチ',       animal: 'クマ',           gem: 'トパーズ',         color: '#D9932B', color2: '#F7C873' },
  PSFL: { name: '孤高のマイスター',     animal: 'カメ',           gem: 'エメラルド',       color: '#1A9A6F', color2: '#5FD39F' },
  PSFH: { name: '縁の下ガーディアン',   animal: 'レッサーパンダ', gem: 'カーネリアン',     color: '#D2583A', color2: '#F59A6B' },
};
