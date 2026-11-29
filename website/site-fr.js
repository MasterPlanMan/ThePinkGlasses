const examples={
  "polite": {
    "image": "polite.png",
    "mode": "POLI",
    "title": "Un peu moins de mordant.",
    "description": "Une demande plus douce, toujours dans un langage familier. Poli ne veut pas forcément dire formel.",
    "quote": "Ben là signons donc la feuille svp!",
    "caption": "Exemple poli · ton adouci, langage familier préservé"
  },
  "vulgar": {
    "image": "vulgar.png",
    "mode": "VULGAIRE",
    "title": "Place aux gros mots.",
    "description": "La même demande, avec beaucoup plus de sacres. La politesse règle les gros mots indépendamment de l’agacement, de l’humour et du point de vue.",
    "quote": "Bon ben tabarnak signe donc la feuille!!!!",
    "caption": "Exemple vulgaire · ajout de sacres québécois"
  },
  "alternate": {
    "image": "vulgar-alt.png",
    "mode": "AUTRE VERSION VULGAIRE",
    "title": "La même idée. Une autre version.",
    "description": "Les réécritures varient à chaque essai. Cette capture montre d’autres gros mots ; ce n’est pas un niveau d’intensité supplémentaire.",
    "quote": "un autre ostie de 24 heures pis un autre criss de revirement de discours",
    "caption": "Autre réécriture vulgaire · réglages exacts non affichés"
  },
  "combined": {
    "image": "combined.png",
    "mode": "VULGAIRE + CLOWN 3 + GAUCHE",
    "title": "Combinez les réglages.",
    "description": "Combinez langage grossier, clown au maximum et point de vue à gauche. Les opinions sont volontairement transformées : c’est une parodie, pas le reflet des convictions des auteurs.",
    "quote": "tabarnak un autre 24 heures pis un autre criss de revirement néolibéral",
    "caption": "Réglages combinés · reformulation politique volontaire"
  }
};
document.querySelectorAll('[data-example]').forEach(button=>button.onclick=()=>{
 const item=examples[button.dataset.example];document.querySelectorAll('[data-example]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});
 for(const key of ['mode','title','description','quote','caption'])document.getElementById('example-'+key).textContent=item[key];
 const image=document.getElementById('example-image');image.src='assets/'+item.image;image.alt=item.caption;
 const shot=document.getElementById('example-shot');shot.dataset.image=image.src;shot.dataset.caption=item.caption+'. Le texte rose est généré par IA, pas une citation authentique de la personne affichée.';
});
const viewer=document.getElementById('viewer');document.querySelectorAll('[data-image]').forEach(button=>button.onclick=()=>{const img=document.getElementById('viewer-image');img.src=button.dataset.image;img.alt=button.querySelector('img').alt;document.getElementById('viewer-caption').textContent=button.dataset.caption;viewer.showModal();});document.getElementById('close-viewer').onclick=()=>viewer.close();viewer.onclick=e=>{if(e.target===viewer)viewer.close();};
document.getElementById('share').onclick=async()=>{try{if(navigator.share){await navigator.share({title:'Pink Glasses',text:'Les mêmes commentaires. D’autres lunettes.',url:location.href});}else{await navigator.clipboard.writeText(location.href);const toast=document.getElementById('toast');toast.textContent='Lien copié';toast.classList.add('visible');setTimeout(()=>toast.classList.remove('visible'),2500);}}catch(e){if(e.name!=='AbortError'){const toast=document.getElementById('toast');toast.textContent='Copiez l’adresse de cette page dans votre navigateur pour la partager.';toast.classList.add('visible');setTimeout(()=>toast.classList.remove('visible'),5000);}}};
