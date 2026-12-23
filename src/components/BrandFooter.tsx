// Robin Bug — Canais (bloco obrigatório em todo app do Robin Bug).
import robin from "../robin-bug.webp";

const U = "eusourobinbug";
type Rede = [string, string, string, string];
const SOC_MAIN: Rede[] = [
  ["YouTube", "YT", "#ff0033", "https://www.youtube.com/@" + U],
  ["Instagram", "IG", "#d62976", "https://www.instagram.com/" + U],
  ["TikTok", "TT", "#111111", "https://www.tiktok.com/@" + U],
  ["Facebook", "FB", "#1877f2", "https://www.facebook.com/profile.php?id=61597163637330"],
  ["Kwai", "KW", "#ff7a00", "https://www.kwai.com/@" + U],
  ["X", "X", "#000000", "https://x.com/" + U],
];
const SOC_FORUM: Rede[] = [
  ["Reddit", "RD", "#ff4500", "https://www.reddit.com/user/" + U],
  ["GitHub", "GH", "#24292f", "https://github.com/" + U],
  ["TabNews", "TN", "#0e7a4a", "https://www.tabnews.com.br/" + U],
];

const Links = ({ list }: { list: Rede[] }) => (
  <div className="socials">
    {list.map(([n, a, c, u]) => (
      <a key={n} className="soc" href={u} target="_blank" rel="noopener" aria-label={`${n} @${U}`}>
        <i style={{ background: c }}>{a}</i>
        <span>{n}</span>
      </a>
    ))}
  </div>
);

export default function BrandFooter() {
  return (
    <footer className="brand">
      <div className="brand-banner">
        <img src={robin} alt="Robin Bug, personagem de capuz com rosto de LED sorrindo, segurando uma lupa diante do computador" loading="lazy" />
        <div className="cap">
          <b>Robin <em>Bug</em> — @eusourobinbug! 🎭🏹</b>
          <span>Criado por Robin Bug</span>
        </div>
      </div>
      <div className="rotulo soc-group">Redes</div>
      <Links list={SOC_MAIN} />
      <div className="rotulo soc-group">Fóruns e comunidades</div>
      <Links list={SOC_FORUM} />
      <p className="sig">Cortes para Vídeos · por Robin Bug — @eusourobinbug</p>
    </footer>
  );
}
