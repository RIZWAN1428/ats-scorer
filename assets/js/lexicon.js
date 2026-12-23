// Skill dictionary, stopwords and wording rules used by the scorer.
// Each skill: canonical name + aliases (lowercase). `cs` = case-sensitive forms
// for short, ambiguous names ("Go", "R", "REST") that would otherwise misfire.

const S = (name, alias = [], cs = []) => ({ name, alias: [name.toLowerCase(), ...alias], cs });

export const SKILLS = [
  // Languages
  S("Python"), S("Java"), S("JavaScript", ["es6", "ecmascript"], ["JS"]),
  S("TypeScript", [], ["TS"]), S("C++", ["cpp"]), S("C#", ["c sharp", "csharp"]),
  S("Go", ["golang"], ["Go"]), S("Rust"), S("Ruby"), S("PHP"), S("Swift"), S("Kotlin"),
  S("Scala"), S("R", [], ["R"]), S("MATLAB"), S("Perl"), S("Dart"), S("Elixir"),
  S("Haskell"), S("Lua"), S("Objective-C", ["objective c", "objc"]), S("Solidity"),
  S("SQL"), S("NoSQL"), S("Bash", ["shell scripting", "shell script"]), S("PowerShell"),
  S("HTML", ["html5"]), S("CSS", ["css3"]), S("Sass", ["scss"]),
  // Frontend
  S("React", ["react.js", "reactjs"]), S("Angular", ["angularjs", "angular.js"]),
  S("Vue", ["vue.js", "vuejs"]), S("Next.js", ["nextjs"]), S("Nuxt", ["nuxt.js"]),
  S("Svelte", ["sveltekit"]), S("Redux"), S("jQuery"), S("Tailwind CSS", ["tailwind"]),
  S("Bootstrap"), S("Material UI", ["mui"]), S("Webpack"), S("Vite"),
  S("Storybook"), S("Three.js", ["threejs"]), S("D3.js", ["d3"]),
  // Backend
  S("Node.js", ["nodejs", "node"]), S("Express", ["express.js", "expressjs"]),
  S("Django"), S("Flask"), S("FastAPI"), S("Spring Boot", ["spring framework", "spring mvc"]),
  S("NestJS", ["nest.js"]), S("Ruby on Rails", ["rails"]), S("Laravel"),
  S(".NET", ["dotnet", ".net core", "asp.net"]), S("GraphQL"), S("gRPC"),
  S("REST APIs", ["rest api", "restful", "restful api", "restful apis"], ["REST"]),
  S("WebSockets", ["websocket"]), S("Microservices", ["microservice", "micro-services"]),
  S("Serverless"), S("Event-driven architecture", ["event-driven", "event driven"]),
  S("RabbitMQ"), S("Kafka", ["apache kafka"]), S("Celery"),
  // Mobile
  S("React Native"), S("Flutter"), S("Android"), S("iOS"), S("SwiftUI"), S("Jetpack Compose"),
  // Data stores
  S("PostgreSQL", ["postgres", "psql"]), S("MySQL"), S("MongoDB", ["mongo"]), S("Redis"),
  S("Elasticsearch", ["elastic search", "opensearch"]), S("DynamoDB"), S("Cassandra"),
  S("SQLite"), S("Oracle"), S("SQL Server", ["mssql", "ms sql", "t-sql", "tsql"]),
  S("Snowflake"), S("BigQuery"), S("Redshift"), S("Databricks"), S("Neo4j"),
  S("Firebase", ["firestore"]), S("Supabase"),
  // Cloud / DevOps
  S("AWS", ["amazon web services", "ec2", "s3"]), S("Azure", ["microsoft azure"]),
  S("GCP", ["google cloud", "google cloud platform"]), S("Docker", ["containerization"]),
  S("Kubernetes", ["k8s", "eks", "gke", "aks"]), S("Terraform"), S("Ansible"), S("Helm"),
  S("Jenkins"), S("GitHub Actions"), S("GitLab CI", ["gitlab ci/cd"]), S("CircleCI"),
  S("CI/CD", ["ci cd", "continuous integration", "continuous delivery", "continuous deployment"]),
  S("Linux", ["unix"]), S("Nginx"), S("Prometheus"), S("Grafana"), S("Datadog"),
  S("Splunk"), S("New Relic"), S("AWS Lambda", ["lambda"]), S("CloudFormation"),
  S("Infrastructure as Code", ["iac"]), S("SRE", ["site reliability"]), S("DevOps"),
  // Data / ML / AI
  S("Machine Learning", [], ["ML"]), S("Deep Learning"), S("NLP", ["natural language processing"]),
  S("Computer Vision"), S("TensorFlow"), S("PyTorch"), S("Keras"),
  S("scikit-learn", ["sklearn", "scikit learn"]), S("Pandas"), S("NumPy"), S("SciPy"),
  S("Spark", ["apache spark", "pyspark"]), S("Hadoop"), S("Airflow", ["apache airflow"]),
  S("dbt"), S("ETL", ["elt", "data pipelines", "data pipeline"]), S("Data Modeling", ["data modelling"]),
  S("Data Warehousing", ["data warehouse"]), S("Statistics", ["statistical analysis"]),
  S("A/B Testing", ["ab testing", "a/b tests", "experimentation"]), S("MLOps"),
  S("LLMs", ["llm", "large language models", "large language model"]),
  S("Generative AI", ["genai", "gen ai"]), S("RAG", ["retrieval augmented generation", "retrieval-augmented generation"]),
  S("LangChain"), S("LlamaIndex"), S("Hugging Face", ["huggingface", "transformers"]),
  S("Prompt Engineering"), S("Vector Databases", ["vector database", "vector db", "pinecone", "weaviate", "qdrant", "chroma"]),
  S("OpenCV"), S("Jupyter"), S("Tableau"), S("Power BI", ["powerbi"]), S("Looker"),
  S("Excel", ["microsoft excel", "ms excel"]), S("Google Analytics", ["ga4"]),
  // Testing / quality
  S("Unit Testing", ["unit tests"]), S("TDD", ["test-driven development", "test driven development"]),
  S("Jest"), S("Pytest"), S("JUnit"), S("Cypress"), S("Playwright"), S("Selenium"),
  S("Mocha"), S("Postman"),
  // Tools / practice
  S("Git"), S("GitHub"), S("GitLab"), S("Jira"), S("Confluence"), S("Figma"),
  S("Agile", ["agile methodologies"]), S("Scrum"), S("Kanban"),
  S("System Design", ["distributed systems", "scalable systems"]), S("OOP", ["object-oriented", "object oriented"]),
  S("Design Patterns"), S("Data Structures"), S("Algorithms"),
  S("Security", ["application security", "appsec"]), S("OAuth", ["oauth2", "oidc"]),
  // Business / product / marketing / finance
  S("Product Management"), S("Project Management"), S("Stakeholder Management"),
  S("Roadmapping", ["product roadmap", "roadmap"]), S("User Research"), S("UX Design", ["user experience"], ["UX"]),
  S("UI Design", ["user interface design"], ["UI"]), S("Wireframing", ["wireframes"]), S("Prototyping"),
  S("SEO", ["search engine optimization"]), S("SEM", ["search engine marketing", "ppc"]),
  S("Content Marketing"), S("Email Marketing"), S("Social Media Marketing"),
  S("Salesforce", ["sfdc"]), S("HubSpot"), S("CRM"), S("B2B"), S("SaaS"),
  S("Financial Modeling", ["financial modelling"]), S("Forecasting"), S("Budgeting"),
  S("Accounting"), S("GAAP"), S("Data Analysis", ["data analytics"]),
  S("Business Intelligence", [], ["BI"]), S("KPIs", ["kpi", "okrs", "okr"]),
  S("Customer Success"), S("Account Management"), S("Lead Generation"), S("Negotiation"),
  // Soft skills (counted with lower weight)
  S("Communication", ["communication skills"]), S("Leadership"), S("Mentoring", ["mentorship", "coaching"]),
  S("Collaboration", ["cross-functional", "cross functional"]), S("Problem Solving", ["problem-solving"]),
];

export const SOFT_SKILLS = new Set(["Communication", "Leadership", "Mentoring", "Collaboration", "Problem Solving"]);

export const STOPWORDS = new Set(`a an the and or but nor to of for in on at by with as is are was were be been being
have has had do does did will would should could may might must shall can this that these those you your yours we our
ours us they their them it its from about into onto over under within without across per via which what who whom whose
where when why how also than then so if not no all any some such both each few more most other same very just only own
etc eg ie e.g i.e plus well able including include includes like new using use used up out off one two three four five
year years month months day days time times etc. must-have nice-to-have`.split(/\s+/));

// Words common in every JD that say nothing about the actual skill being asked for.
export const GENERIC_JD_WORDS = new Set(`experience experienced experiences ability abilities skill skills knowledge
understanding strong excellent good great solid proven demonstrated familiarity familiar proficiency proficient
expertise expert work working works role roles position job candidate candidates team teams company environment
opportunity responsibilities responsibility requirements requirement qualifications qualification preferred required
minimum bonus ideal ideally looking seeking join help helping ensure ensuring support supporting related relevant
various multiple key based level high highly fast-paced paced passion passionate self-starter motivated detail-oriented
degree bachelor bachelors master masters equivalent field plus years year hands-on hands background track record
deliver delivering build building develop developing design designing create creating manage managing lead leading
drive driving own owning closely collaborate collaborating partner partners stakeholders business across
best practices practice quality high-quality world-class end end-to-end day-to-day new existing current future
make making take taking get getting professional professionally industry provide providing need needs want wants will would love bring part parts`.split(/\s+/));

// JD section headings that describe the company, perks or legal text rather than the job itself.
export const JD_DROP_HEADINGS = [
  /about (us|the company|the team|our company|[a-z0-9&.\- ]{1,30})$/i, /who we are/i, /our (mission|story|values|culture|vision)/i,
  /why (join|work|you'?ll love)/i, /life at/i, /benefits?/i, /perks/i, /what we offer/i, /compensation/i,
  /salary/i, /pay (range|transparency)/i, /equal (employment )?opportunit/i, /\beeo\b/i, /diversity/i,
  /how to apply/i, /application process/i, /interview process/i, /location/i, /work (model|arrangement)/i,
  /privacy/i, /disclaimer/i, /accommodation/i, /our (offices|investors|funding)/i,
];

export const JD_REQUIRED_HEADINGS = [/requirement/i, /qualification/i, /must[- ]have/i, /what you('|’)?ll (need|bring)/i,
  /who you are/i, /you have/i, /skills/i, /what we('|’)?re looking for/i, /about you/i, /you should have/i, /minimum/i, /basic/i];

export const JD_PREFERRED_HEADINGS = [/preferred/i, /nice[- ]to[- ]have/i, /bonus/i, /plus/i, /good to have/i, /desired/i, /extra credit/i];

export const JD_DUTY_HEADINGS = [/responsibilit/i, /what you('|’)?ll do/i, /the role/i, /your role/i, /day[- ]to[- ]day/i,
  /duties/i, /what you will do/i, /in this role/i, /your impact/i, /the job/i, /overview/i, /job description/i];

// Sentences that talk about the employer, perks or legal boilerplate, even outside a labelled section.
export const COMPANY_SENTENCE = new RegExp([
  "\\bwe are (a|an|the)\\b", "\\bwe('| a)re (building|on a mission|backed|proud|hiring)", "\\bour mission\\b", "\\bfounded in\\b",
  "\\bheadquartered\\b", "\\bbacked by\\b", "\\bseries [a-e]\\b", "\\bventure[- ]backed\\b", "\\bfortune \\d+",
  "\\bequal opportunity\\b", "\\bwithout regard to\\b", "\\bregardless of (race|gender)", "\\b401\\(?k\\)?",
  "\\bhealth (insurance|benefits)\\b", "\\bdental\\b", "\\bparental leave\\b", "\\bpaid time off\\b", "\\bpto\\b",
  "\\bstock options\\b", "\\bequity\\b", "\\bsalary range\\b", "\\bbase salary\\b", "\\$\\s?\\d{2,3}(,\\d{3}|k)",
  "\\bper annum\\b", "\\bvisa sponsorship\\b", "\\breasonable accommodation", "\\bglassdoor\\b", "\\bour customers include\\b",
  "\\btrusted by\\b", "\\bmillions of (users|customers|people)\\b", "\\bcountries\\b.*\\boffices?\\b",
].join("|"), "i");

export const WEAK_PHRASES = [
  [/^responsible for (\w+ing)\b/i, (m) => cap(pastTense(m[1]))],
  [/^responsible for\b/i, () => "Owned"],
  [/^(worked|working) on (\w+ing)\b/i, (m) => cap(pastTense(m[2]))],
  [/^(worked|working) on\b/i, () => "Built"],
  [/^(helped|assisted|aided) (to |in )?(\w+)/i, (m) => cap(pastTense(m[3]))],
  [/^involved in (\w+ing)\b/i, (m) => cap(pastTense(m[1]))],
  [/^involved in\b/i, () => "Contributed to"],
  [/^participated in\b/i, () => "Contributed to"],
  [/^tasked with (\w+ing)\b/i, (m) => cap(pastTense(m[1]))],
  [/^duties included\b/i, () => "Delivered"],
  [/^handled\b/i, () => "Managed"],
  [/^did\b/i, () => "Executed"],
  [/^made\b/i, () => "Created"],
  [/^used\b/i, () => "Applied"],
];

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

export function pastTense(word) {
  const w = word.toLowerCase();
  const irregular = { build: "built", lead: "led", write: "wrote", run: "ran", make: "made", drive: "drove", design: "designed",
    building: "built", leading: "led", writing: "wrote", running: "ran", making: "made", driving: "drove", managing: "managed",
    creating: "created", developing: "developed", maintaining: "maintained", improving: "improved", implementing: "implemented",
    analyzing: "analyzed", coordinating: "coordinated", testing: "tested", supporting: "supported", planning: "planned" };
  if (irregular[w]) return irregular[w];
  if (w.endsWith("ing")) {
    const stem = w.slice(0, -3);
    if (/([^aeiou])\1$/.test(stem)) return stem.slice(0, -1) + "ed"; // planning -> planned
    if (/[^aeiou][aeiou][^aeiouwxy]$/.test(stem) && stem.length <= 4) return stem + "ed";
    return (/(at|iz|is|uc|rv|bl|ag|in)$/.test(stem) ? stem + "e" : stem) + "d";
  }
  if (w.endsWith("e")) return w + "d";
  if (w.endsWith("ed")) return w;
  return w + "ed";
}

// Verbs that can open a JD phrase ("improve observability") so we rewrite as "and improved observability".
export const PHRASE_VERBS = new Set(`improve mentor build design own drive lead manage develop deliver scale optimize maintain
implement analyze collaborate partner define write create automate monitor support ensure migrate architect ship launch
reduce increase grow establish evaluate research test deploy integrate coordinate execute plan streamline`.split(/\s+/));

export const DEGREES = [
  { level: 3, label: "PhD", re: /\b(ph\.?d|doctorate|doctoral)\b/i },
  { level: 2, label: "Master's", re: /\b(master'?s?|m\.?s\.?c?|m\.?eng|mba|m\.?tech|ms in)\b/i },
  { level: 1, label: "Bachelor's", re: /\b(bachelor'?s?|b\.?s\.?c?|b\.?a\.?|b\.?eng|b\.?tech|b\.?e\.|undergraduate degree|bs in|ba in)\b/i },
];

export const SENIORITY = new Set(["senior", "sr", "junior", "jr", "lead", "principal", "staff", "head", "chief", "associate",
  "intern", "entry", "mid", "level", "i", "ii", "iii", "iv", "1", "2", "3", "remote", "hybrid", "onsite", "contract", "full-time", "part-time"]);

export const RESUME_SECTIONS = {
  summary: /^(professional |career )?(summary|profile|objective|about( me)?|overview|headline)\b/i,
  experience: /^(professional |work |relevant |employment )?(experience|history|employment|career history)\b|^work history/i,
  education: /^(education|academic|qualifications|academics)\b/i,
  skills: /^(technical |core |key )?(skills|competencies|technologies|tech stack|tools|expertise|toolkit)\b/i,
  projects: /^(personal |selected |key )?projects?\b/i,
  certifications: /^(certifications?|licenses?|courses|training)\b/i,
};
