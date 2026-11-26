/* Démonstration de la page « Set » avec des morceaux INVENTÉS (aucune vraie donnée). Un bloc = un morceau : largeur = durée, couleur = tonalité (roue Camelot). */
(function () {
  var T = [
    ["Velours", "7B", 122, 3, 345], ["Lueur", "8B", 124, 4, 388], ["Fréquence 9", "9A", 126, 5, 401], ["Nuit Blanche", "8A", 128, 6, 372],
    ["Onde porteuse", "9B", 132, 6, 356], ["Acier", "12A", 138, 7, 301], ["Brume", "5A", 140, 8, 318], ["Zone 4", "2A", 150, 8, 262],
    ["Ligne 13", "3A", 160, 9, 280], ["Dernier métro", "11A", 174, 9, 289], ["Cendres vives", "10A", 172, 8, 301], ["Retour au calme", "6B", 130, 5, 420],
  ];
  var FLAG = { 3: "o", 7: "r", 9: "o", 10: "r" }; // passages à surveiller (inventés)
  var el = document.getElementById("frise");
  if (!el) return;
  function colour(k) { var n = parseInt(k, 10), minor = /A$/.test(k); return "hsl(" + (((n - 1) * 30 + 150) % 360) + " " + (minor ? 70 : 55) + "% " + (minor ? 56 : 66) + "%)"; }
  var w = 900, h = 96, n = T.length;
  var pts = T.map(function (t, i) { return [10 + (i / (n - 1)) * (w - 20), h - 10 - ((t[3] - 1) / 8) * (h - 20)]; });
  var line = pts.map(function (p) { return p.join(","); }).join(" ");
  var svg = '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true"><polygon points="10,' + (h - 10) + " " + line + " " + (w - 10) + "," + (h - 10) + '" fill="rgba(255,122,26,.14)"/><polyline points="' + line + '" fill="none" stroke="#ff7a1a" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
  var blocks = T.map(function (t, i) {
    return '<div class="blk" style="--w:' + t[4] + ";background:" + colour(t[1]) + '">' + (FLAG[i] ? '<i class="dot ' + FLAG[i] + '"></i>' : "") + "<b>" + t[0] + "</b><span>" + t[1] + " · " + t[2] + "</span></div>";
  }).join("");
  el.innerHTML = svg + '<div class="blocks">' + blocks + "</div>";
})();
