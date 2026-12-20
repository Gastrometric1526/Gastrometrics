/**
 * Textos del correo personal de fin de mes gratis (docs/378). El español es el texto del dueño,
 * casi palabra por palabra; los demás idiomas son su traducción. {name} = primer nombre;
 * {inviter} = quien invitó (solo en `freeMonthInvitee`).
 */

import type { EmailLang } from "./email-labels"

export interface FounderCheckinCopy {
  subject: string
  greetingName: string
  greetingNoName: string
  intro: string[]
  questionsIntro: string
  questions: string[]
  freeMonthFounder: string
  /** Solo a la fundadora que ya aseguró su lugar (docs/454). */
  founderPrice: string
  freeMonthInvitee: string
  freeMonthInviteeNoName: string
  after: string[]
  closing: string
  role: string
  unsubscribe: string
}

export const FOUNDER_CHECKIN_COPY: Record<EmailLang, FounderCheckinCopy> = {
  es: {
    subject: "¿Cómo te ha ido con GastroMetrics?",
    greetingName: "Hola, {name}:",
    greetingNoName: "Hola:",
    intro: [
      "Mi nombre es José Daniel Romero y soy el creador de GastroMetrics.",
      "Quería tomarme un momento para saludarte personalmente y agradecerte por formar parte de este proyecto.",
      "GastroMetrics nació de mi propia experiencia en el mundo de la gastronomía y de una necesidad que veía constantemente en las cocinas: contar con mejores herramientas para organizar, controlar y entender lo que sucede dentro de un negocio gastronómico.",
      "Estoy trabajando para convertir GastroMetrics en una herramienta realmente útil para chefs, emprendedores y negocios del sector. Por eso, me interesa mucho conocer la experiencia de las personas que ya están utilizando la plataforma.",
    ],
    questionsIntro: "Me gustaría saber cómo te ha ido hasta ahora:",
    questions: [
      "¿Qué te ha parecido GastroMetrics?",
      "¿Qué funciones te han resultado más útiles?",
      "¿Has encontrado alguna dificultad o algo que consideres que deberíamos mejorar?",
      "¿Qué te gustaría encontrar en la plataforma en el futuro?",
    ],
    founderPrice: "Y una buena noticia: como ya creaste tus 5 recetas, te quedas como cocina fundadora. Si sigues con un plan pagado, pagas 33.4 % menos para siempre, en cualquier plan: Home Cook queda en 9.99 USD al mes.",
    freeMonthFounder:
      "También quisiera preguntarte algo importante: ahora que estás utilizando el beneficio del mes gratuito de Cocina Fundadora, ¿te has planteado continuar utilizando GastroMetrics una vez que termine ese periodo?",
    freeMonthInvitee:
      "También quisiera preguntarte algo importante: ahora que estás utilizando el mes gratuito de Chef Ejecutivo que recibiste por invitación de {inviter}, ¿te has planteado continuar utilizando GastroMetrics una vez que termine ese periodo?",
    freeMonthInviteeNoName:
      "También quisiera preguntarte algo importante: ahora que estás utilizando el mes gratuito de Chef Ejecutivo que recibiste por invitación, ¿te has planteado continuar utilizando GastroMetrics una vez que termine ese periodo?",
    after: [
      "Me interesa conocer tu opinión sincera, independientemente de cuál sea tu respuesta. Me gustaría entender si la plataforma realmente está aportando valor a tu trabajo, si considerarías contratar alguno de los planes disponibles o si hay algo que todavía necesitarías para tomar esa decisión.",
      "No se trata de ningún compromiso de tu parte. Como creador del proyecto, quiero escuchar directamente a quienes lo utilizan y entender qué debemos mejorar para que GastroMetrics sea una herramienta por la que realmente valga la pena pagar.",
      "Muchas gracias por tu tiempo y por formar parte de GastroMetrics.",
    ],
    closing: "Un cordial saludo,",
    role: "Fundador y creador de GastroMetrics",
    unsubscribe: "Si prefieres no recibir más correos como este, puedes darte de baja aquí:",
  },
  en: {
    subject: "How has GastroMetrics been going for you?",
    greetingName: "Hi {name},",
    greetingNoName: "Hi,",
    intro: [
      "My name is José Daniel Romero, and I'm the creator of GastroMetrics.",
      "I wanted to take a moment to say hello personally and thank you for being part of this project.",
      "GastroMetrics grew out of my own experience in the food world and a need I kept seeing in kitchens: better tools to organize, control and understand what happens inside a food business.",
      "I'm working to make GastroMetrics a truly useful tool for chefs, entrepreneurs and food businesses. That's why I'd really like to hear from the people who are already using the platform.",
    ],
    questionsIntro: "I'd love to know how it's been going so far:",
    questions: [
      "What do you think of GastroMetrics?",
      "Which features have been most useful to you?",
      "Have you run into any difficulty, or anything you think we should improve?",
      "What would you like to find in the platform in the future?",
    ],
    founderPrice: "And some good news: since you've already created your 5 recipes, you stay a founding kitchen. If you continue on a paid plan, you pay 33.4 % less for good, on any plan: Home Cook is 9.99 USD a month.",
    freeMonthFounder:
      "I'd also like to ask you something important: now that you're using the free Founding Kitchen month, have you considered continuing with GastroMetrics once that period ends?",
    freeMonthInvitee:
      "I'd also like to ask you something important: now that you're using the free month of Chef Ejecutivo you received through {inviter}'s invitation, have you considered continuing with GastroMetrics once that period ends?",
    freeMonthInviteeNoName:
      "I'd also like to ask you something important: now that you're using the free month of Chef Ejecutivo you received through an invitation, have you considered continuing with GastroMetrics once that period ends?",
    after: [
      "I'd value your honest opinion, whatever your answer is. I'd like to understand whether the platform is really adding value to your work, whether you'd consider one of the available plans, or whether there's something you'd still need to make that decision.",
      "This isn't any kind of commitment on your part. As the creator of the project, I want to hear directly from the people who use it and understand what we need to improve so GastroMetrics is a tool that's truly worth paying for.",
      "Thank you so much for your time and for being part of GastroMetrics.",
    ],
    closing: "Best regards,",
    role: "Founder and creator of GastroMetrics",
    unsubscribe: "If you'd rather not receive emails like this, you can unsubscribe here:",
  },
  da: {
    subject: "Hvordan går det med GastroMetrics?",
    greetingName: "Hej {name}",
    greetingNoName: "Hej",
    intro: [
      "Mit navn er José Daniel Romero, og jeg er skaberen af GastroMetrics.",
      "Jeg ville gerne tage et øjeblik til at hilse personligt på dig og takke dig for at være en del af projektet.",
      "GastroMetrics opstod ud fra min egen erfaring i gastronomien og et behov, jeg hele tiden så i køkkenerne: bedre værktøjer til at organisere, styre og forstå, hvad der sker i en madvirksomhed.",
      "Jeg arbejder på at gøre GastroMetrics til et virkelig nyttigt værktøj for kokke, iværksættere og virksomheder i branchen. Derfor vil jeg meget gerne høre om oplevelsen fra dem, der allerede bruger platformen.",
    ],
    questionsIntro: "Jeg vil gerne høre, hvordan det er gået indtil nu:",
    questions: [
      "Hvad synes du om GastroMetrics?",
      "Hvilke funktioner har været mest nyttige for dig?",
      "Er du stødt på problemer eller noget, du synes, vi bør forbedre?",
      "Hvad kunne du tænke dig at finde på platformen i fremtiden?",
    ],
    founderPrice: "Og en god nyhed: da du allerede har lavet dine 5 opskrifter, forbliver du stiftende køkken. Fortsætter du med et betalt abonnement, betaler du 33.4 % mindre for altid, på alle abonnementer: Home Cook koster 9.99 USD om måneden.",
    freeMonthFounder:
      "Jeg vil også gerne spørge dig om noget vigtigt: nu hvor du bruger den gratis måned som Stiftende køkken, har du så overvejet at fortsætte med GastroMetrics, når perioden slutter?",
    freeMonthInvitee:
      "Jeg vil også gerne spørge dig om noget vigtigt: nu hvor du bruger den gratis måned med Chef Ejecutivo, som du fik gennem {inviter}s invitation, har du så overvejet at fortsætte med GastroMetrics, når perioden slutter?",
    freeMonthInviteeNoName:
      "Jeg vil også gerne spørge dig om noget vigtigt: nu hvor du bruger den gratis måned med Chef Ejecutivo, som du fik gennem en invitation, har du så overvejet at fortsætte med GastroMetrics, når perioden slutter?",
    after: [
      "Jeg vil gerne høre din ærlige mening, uanset hvad dit svar er. Jeg vil gerne forstå, om platformen virkelig giver værdi i dit arbejde, om du ville overveje en af de tilgængelige planer, eller om der stadig er noget, du mangler for at tage den beslutning.",
      "Det forpligter dig ikke til noget. Som skaber af projektet vil jeg høre direkte fra dem, der bruger det, og forstå, hvad vi skal forbedre, så GastroMetrics bliver et værktøj, der virkelig er værd at betale for.",
      "Tusind tak for din tid, og fordi du er en del af GastroMetrics.",
    ],
    closing: "Venlig hilsen",
    role: "Stifter og skaber af GastroMetrics",
    unsubscribe: "Hvis du ikke vil have flere e-mails som denne, kan du framelde dig her:",
  },
  fr: {
    subject: "Comment se passe votre expérience avec GastroMetrics ?",
    greetingName: "Bonjour {name},",
    greetingNoName: "Bonjour,",
    intro: [
      "Je m'appelle José Daniel Romero et je suis le créateur de GastroMetrics.",
      "Je voulais prendre un moment pour vous saluer personnellement et vous remercier de faire partie de ce projet.",
      "GastroMetrics est né de ma propre expérience dans le monde de la gastronomie et d'un besoin que je voyais sans cesse dans les cuisines : disposer de meilleurs outils pour organiser, contrôler et comprendre ce qui se passe dans un établissement.",
      "Je travaille pour faire de GastroMetrics un outil vraiment utile pour les chefs, les entrepreneurs et les établissements du secteur. C'est pourquoi l'expérience des personnes qui utilisent déjà la plateforme m'intéresse beaucoup.",
    ],
    questionsIntro: "J'aimerais savoir comment cela se passe jusqu'à présent :",
    questions: [
      "Que pensez-vous de GastroMetrics ?",
      "Quelles fonctions vous ont été les plus utiles ?",
      "Avez-vous rencontré une difficulté ou quelque chose que nous devrions améliorer selon vous ?",
      "Qu'aimeriez-vous trouver sur la plateforme à l'avenir ?",
    ],
    founderPrice: "Et une bonne nouvelle : comme vous avez déjà créé vos 5 recettes, vous restez une cuisine fondatrice. Si vous continuez avec un forfait payant, vous payez 33.4 % de moins pour toujours, sur tous les forfaits : Home Cook passe à 9.99 USD par mois.",
    freeMonthFounder:
      "J'aimerais aussi vous poser une question importante : maintenant que vous profitez du mois gratuit de Cuisine fondatrice, avez-vous envisagé de continuer à utiliser GastroMetrics une fois cette période terminée ?",
    freeMonthInvitee:
      "J'aimerais aussi vous poser une question importante : maintenant que vous profitez du mois gratuit de Chef Ejecutivo reçu grâce à l'invitation de {inviter}, avez-vous envisagé de continuer à utiliser GastroMetrics une fois cette période terminée ?",
    freeMonthInviteeNoName:
      "J'aimerais aussi vous poser une question importante : maintenant que vous profitez du mois gratuit de Chef Ejecutivo reçu grâce à une invitation, avez-vous envisagé de continuer à utiliser GastroMetrics une fois cette période terminée ?",
    after: [
      "Votre avis sincère m'intéresse, quelle que soit votre réponse. J'aimerais comprendre si la plateforme apporte vraiment de la valeur à votre travail, si vous envisageriez de souscrire l'un des forfaits disponibles, ou s'il vous manque encore quelque chose pour prendre cette décision.",
      "Cela ne vous engage à rien. En tant que créateur du projet, je veux écouter directement celles et ceux qui l'utilisent et comprendre ce que nous devons améliorer pour que GastroMetrics soit un outil qui vaille vraiment la peine d'être payé.",
      "Merci beaucoup pour votre temps et de faire partie de GastroMetrics.",
    ],
    closing: "Bien cordialement,",
    role: "Fondateur et créateur de GastroMetrics",
    unsubscribe: "Si vous préférez ne plus recevoir ce type d'e-mail, vous pouvez vous désabonner ici :",
  },
  pt: {
    subject: "Como está sendo sua experiência com o GastroMetrics?",
    greetingName: "Olá, {name}!",
    greetingNoName: "Olá!",
    intro: [
      "Meu nome é José Daniel Romero e sou o criador do GastroMetrics.",
      "Queria tirar um momento para cumprimentar você pessoalmente e agradecer por fazer parte deste projeto.",
      "O GastroMetrics nasceu da minha própria experiência no mundo da gastronomia e de uma necessidade que eu via o tempo todo nas cozinhas: ter ferramentas melhores para organizar, controlar e entender o que acontece dentro de um negócio de alimentação.",
      "Estou trabalhando para transformar o GastroMetrics em uma ferramenta realmente útil para chefs, empreendedores e negócios do setor. Por isso, tenho muito interesse em conhecer a experiência de quem já usa a plataforma.",
    ],
    questionsIntro: "Gostaria de saber como tem sido até agora:",
    questions: [
      "O que você achou do GastroMetrics?",
      "Quais funções foram mais úteis para você?",
      "Você encontrou alguma dificuldade ou algo que acha que deveríamos melhorar?",
      "O que você gostaria de encontrar na plataforma no futuro?",
    ],
    founderPrice: "E uma boa notícia: como você já criou suas 5 receitas, continua como cozinha fundadora. Se seguir com um plano pago, você paga 33.4 % a menos para sempre, em qualquer plano: o Home Cook fica em 9.99 USD por mês.",
    freeMonthFounder:
      "Também queria perguntar algo importante: agora que você está usando o mês grátis de Cozinha Fundadora, já pensou em continuar usando o GastroMetrics quando esse período terminar?",
    freeMonthInvitee:
      "Também queria perguntar algo importante: agora que você está usando o mês grátis de Chef Ejecutivo que recebeu pelo convite de {inviter}, já pensou em continuar usando o GastroMetrics quando esse período terminar?",
    freeMonthInviteeNoName:
      "Também queria perguntar algo importante: agora que você está usando o mês grátis de Chef Ejecutivo que recebeu por convite, já pensou em continuar usando o GastroMetrics quando esse período terminar?",
    after: [
      "Quero saber sua opinião sincera, seja qual for a sua resposta. Gostaria de entender se a plataforma realmente está trazendo valor para o seu trabalho, se você consideraria contratar algum dos planos disponíveis ou se ainda falta algo para tomar essa decisão.",
      "Isso não é nenhum compromisso da sua parte. Como criador do projeto, quero ouvir diretamente quem o usa e entender o que precisamos melhorar para que o GastroMetrics seja uma ferramenta que realmente valha a pena pagar.",
      "Muito obrigado pelo seu tempo e por fazer parte do GastroMetrics.",
    ],
    closing: "Um abraço,",
    role: "Fundador e criador do GastroMetrics",
    unsubscribe: "Se preferir não receber mais e-mails como este, você pode cancelar aqui:",
  },
  zh: {
    subject: "你使用 GastroMetrics 感觉如何？",
    greetingName: "{name}，你好：",
    greetingNoName: "你好：",
    intro: [
      "我是 José Daniel Romero，GastroMetrics 的创建者。",
      "我想花一点时间亲自向你问好，并感谢你成为这个项目的一员。",
      "GastroMetrics 源于我自己在餐饮行业的经历，以及我在厨房里一再看到的需求：用更好的工具来组织、管理和了解餐饮生意中发生的一切。",
      "我正在努力让 GastroMetrics 成为对厨师、创业者和餐饮企业真正有用的工具。因此，我非常希望了解已经在使用这个平台的人的体验。",
    ],
    questionsIntro: "我想知道到目前为止你用得怎么样：",
    questions: [
      "你觉得 GastroMetrics 怎么样？",
      "哪些功能对你最有用？",
      "你有没有遇到什么困难，或者觉得我们应该改进的地方？",
      "将来你希望在平台上看到什么？",
    ],
    founderPrice: "还有一个好消息：你已经创建了 5 个配方，所以会继续保留创始厨房身份。如果你继续使用付费套餐，任何套餐都永久少付 33.4 %：Home Cook 每月 9.99 USD。",
    freeMonthFounder:
      "我还想问你一个重要的问题：你现在正在使用“创始厨房”的免费月，等这段时间结束后，你有没有考虑继续使用 GastroMetrics？",
    freeMonthInvitee:
      "我还想问你一个重要的问题：你现在正在使用通过 {inviter} 的邀请获得的 Chef Ejecutivo 免费月，等这段时间结束后，你有没有考虑继续使用 GastroMetrics？",
    freeMonthInviteeNoName:
      "我还想问你一个重要的问题：你现在正在使用通过邀请获得的 Chef Ejecutivo 免费月，等这段时间结束后，你有没有考虑继续使用 GastroMetrics？",
    after: [
      "无论你的回答是什么，我都希望听到你真实的想法。我想了解这个平台是否真的为你的工作带来了价值，你是否会考虑订阅某个套餐，或者你还需要什么才能做出这个决定。",
      "这对你没有任何约束。作为这个项目的创建者，我想直接听听使用者的声音，了解我们需要改进什么，让 GastroMetrics 成为真正值得付费的工具。",
      "非常感谢你抽出时间，也感谢你成为 GastroMetrics 的一员。",
    ],
    closing: "诚挚的问候，",
    role: "GastroMetrics 创始人",
    unsubscribe: "如果你不想再收到这类邮件，可以在这里退订：",
  },
}
