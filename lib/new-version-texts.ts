/**
 * Textos de «la pantalla no cargó completa» (docs/444). Van aquí y no en lib/i18n/locales/ porque
 * se muestran justo cuando los archivos de la app (incluidos los textos) pueden no haber cargado.
 */
export const RECOVERY_TEXTS = {
  es: { title: "La pantalla no cargó completa", body: "Puede ser una versión nueva o tu conexión. Termina lo que estás escribiendo y recarga.", reload: "Recargar", errorTitle: "Algo falló en esta pantalla", errorBody: "Recarga para intentarlo otra vez. Lo que ya guardaste sigue en tu cuenta.", home: "Ir al inicio" },
  en: { title: "The screen didn’t load completely", body: "It may be a new version or your connection. Finish what you’re typing and reload.", reload: "Reload", errorTitle: "Something failed on this screen", errorBody: "Reload to try again. What you already saved is still in your account.", home: "Go to the home page" },
  da: { title: "Skærmen blev ikke indlæst helt", body: "Det kan være en ny version eller din forbindelse. Skriv færdig, og genindlæs.", reload: "Genindlæs", errorTitle: "Noget gik galt på denne skærm", errorBody: "Genindlæs for at prøve igen. Det, du har gemt, ligger stadig på din konto.", home: "Gå til forsiden" },
  fr: { title: "L’écran ne s’est pas chargé entièrement", body: "Il s’agit peut-être d’une nouvelle version ou de votre connexion. Terminez votre saisie, puis rechargez.", reload: "Recharger", errorTitle: "Un problème est survenu sur cet écran", errorBody: "Rechargez pour réessayer. Ce que vous avez enregistré est toujours dans votre compte.", home: "Aller à l’accueil" },
  pt: { title: "A tela não carregou por completo", body: "Pode ser uma versão nova ou a sua conexão. Termine o que está escrevendo e recarregue.", reload: "Recarregar", errorTitle: "Algo falhou nesta tela", errorBody: "Recarregue para tentar de novo. O que você já salvou continua na sua conta.", home: "Ir para o início" },
  zh: { title: "页面没有完全加载", body: "可能是有新版本，也可能是网络问题。请先完成输入，然后重新加载。", reload: "重新加载", errorTitle: "此页面出错了", errorBody: "请重新加载再试一次。已保存的内容仍在你的账户中。", home: "返回首页" },
} as const

export type RecoveryLanguage = keyof typeof RECOVERY_TEXTS
