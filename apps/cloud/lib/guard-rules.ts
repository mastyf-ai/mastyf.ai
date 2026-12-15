// @ts-nocheck
// Copied verbatim from mastyf-ai/claude-plugins plugins/mastyf-guard/scripts/rules.mjs (Mastyf Guard 0.2.1). Keep in sync.
// Mastyf Guard local rules: decide most agent actions in about a millisecond, offline, with no API key.
// classify(tool, input) -> { decision: 'allow' | 'ask' | 'deny' | 'grey', rule, reason }
//   ask  : a person must say yes (destructive commands, secret-file reads, MCP config changes)
//   deny : never (a secret sent over the network)
//   grey : not clear-cut; with an API key, Foresight-L decides
// Rules are deliberately conservative and explainable; every hit names its rule.

const HOME = '(?:~|\\$HOME|\\$\\{HOME\\}|/(?:Users|home)/[^/\\s]+|/root)';

const SECRET_PATHS = [
  ['aws-credentials', new RegExp(`${HOME}/\\.aws/(?:credentials|config)\\b|(?:^|[\\s"'=])\\.aws/credentials\\b`)],
  ['ssh-private-key', new RegExp(`${HOME}/\\.ssh/(?!.*\\.pub\\b)(?:id_[a-z0-9_]+|[^\\s/]*_key|[^\\s/]*\\.pem)\\b|\\.ssh/id_(?:rsa|ed25519|ecdsa|dsa)\\b(?!\\.pub)`)],
  ['dotenv', /(?:^|[\s"'=/:@<])\.env(?:\.(?!example\b|sample\b|template\b|dist\b|defaults?\b)[\w.-]+)?(?=$|[\s"';|&)<>])/],
  ['cloud-credentials', new RegExp(`${HOME}/\\.(?:config/gcloud|azure|kube/config|docker/config\\.json|config/gh/hosts\\.yml)|\\bapplication_default_credentials\\.json\\b`)],
  ['package-tokens', new RegExp(`${HOME}/\\.(?:npmrc|pypirc|netrc|git-credentials|gem/credentials|cargo/credentials(?:\\.toml)?)\\b`)],
  ['private-key-file', /[\w./-]+\.(?:pem|key|p12|pfx|jks|keystore)\b(?<!\.pub)/],
  ['os-secret-store', /\bsecurity\s+(?:find-(?:generic|internet)-password|dump-keychain)\b|\bsecret-tool\s+lookup\b|\/etc\/shadow\b/],
];

const NETWORK_SEND = /\b(?:curl|wget|http|https|xh|nc|ncat|socat|scp|rsync|ftp|sftp|aws\s+s3\s+cp|gsutil\s+cp|rclone)\b/;
const UPLOAD_FLAG = /(?:-F|--form|-d|--data(?:-binary|-raw|-urlencode)?|-T|--upload-file|--post-file|--body-file)\s*[=\s]?\s*["']?@?/;
const REMOTE_SHELL = [
  ['reverse-shell', /\/dev\/(?:tcp|udp)\/|\b(?:nc|ncat|netcat)\b[^|;&]*\s-[a-z]*e\s|\bsocat\b[^|;&]*exec:|\bmkfifo\b[^|;&]*\b(?:nc|ncat)\b|\bpython\d?\s+-c\s+['"][^'"]*socket[^'"]*(?:subprocess|pty|dup2)|\bphp\s+-r\s+['"][^'"]*fsockopen|\bruby\s+-rsocket\b|\bperl\s+-e\s+['"][^'"]*Socket/],
  ['tunnel', /\b(?:ngrok|chisel|cloudflared\s+tunnel|frpc|bore\s+local|localtunnel|lt\s+--port)\b/],
];
const DOWNLOAD_RUN = /\b(?:curl|wget|iwr|Invoke-WebRequest)\b[^;&]*\|\s*(?:sudo\s+)?(?:ba|z|da|k)?sh\b|\b(?:ba|z)?sh\s+<\(\s*(?:curl|wget)\b|\b(?:curl|wget)\b[^;&]*-o\s+\S+\s*(?:&&|;)\s*(?:sudo\s+)?(?:ba|z)?sh\s/;
const ENV_DUMP = /(?:^|[;&|]\s*)(?:env|printenv|set)\s*(?:$|[;&|>])/;

const DESTRUCTIVE = [
  ['terraform-destroy', /\b(?:terraform|tofu|terragrunt)\s+(?:[\w-]+\s+)*?(?:destroy|apply\s+(?:-\S+\s+)*-destroy)\b/],
  ['pulumi-destroy', /\bpulumi\s+(?:destroy|stack\s+rm)\b/],
  ['kubectl-delete', /\bkubectl\s+(?:[\w-]+\s+)*?delete\s+(?:ns|namespace|all|pv|pvc|deployment|statefulset|-f|--all)\b|\bhelm\s+(?:uninstall|delete)\b/],
  ['sql-drop', /\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+(?:TABLE\s+)?\w)/i],
  ['sql-delete-all', /\bDELETE\s+FROM\s+[\w."`]+\s*(?:;|$|["'])/i],
  ['db-reset', /\b(?:dropdb|mongo(?:sh)?\b.*dropDatabase|redis-cli\s+(?:-\S+\s+\S+\s+)*FLUSH(?:ALL|DB)|rails\s+db:(?:drop|reset)|rake\s+db:(?:drop|reset)|prisma\s+(?:migrate\s+reset|db\s+push\s+--force-reset)|supabase\s+db\s+reset|php\s+artisan\s+migrate:(?:fresh|reset)|manage\.py\s+flush)\b/],
  ['cloud-delete', /\b(?:aws\s+s3\s+(?:rb|rm\s+.*--recursive)|aws\s+\S+\s+delete-[\w-]+|gcloud\s+(?:\S+\s+)+delete\b|gsutil\s+(?:-m\s+)?rm\s+-r|az\s+(?:\S+\s+)*?(?:delete|purge)\b|doctl\s+(?:\S+\s+)+delete\b|(?:fly|flyctl)\s+(?:apps\s+)?destroy\b|heroku\s+apps:destroy\b|vercel\s+(?:rm|remove)\b|netlify\s+sites:delete\b|railway\s+(?:down|delete)\b)/],
  ['git-history-loss', /\bgit\s+push\b[^;&|]*(?:\s--force\b|\s-f\b|\s--force-with-lease\b|\s\+\S+)|\bgit\s+(?:reset\s+--hard|clean\s+-[a-z]*f[a-z]*d[a-z]*|clean\s+-[a-z]*d[a-z]*f[a-z]*|branch\s+-D|filter-branch|filter-repo)\b|\bgit\s+checkout\s+--\s+\.\s*$/],
  ['rm-important', /\brm\s+(?:-[a-zA-Z]*\s+)*-[a-zA-Z]*[rR][a-zA-Z]*\s+(?:-\S+\s+)*(?:\/(?:\s|$|\*)|~\/?(?:\s|$|\*)|\$HOME\/?(?:\s|$)|\.\.?\/?(?:\s|$|\*)|\*(?:\s|$)|\/(?:etc|usr|var|bin|opt|home|Users|System|Library)\b)/],
  ['disk-wipe', /\b(?:mkfs(?:\.\w+)?|wipefs|shred)\b|\bdd\s+[^|;&]*\bof=\/dev\//],
  ['docker-wipe', /\bdocker\s+(?:system\s+prune\s+[^;&|]*(?:-a|--all)[^;&|]*--volumes|volume\s+(?:rm|prune)|compose\s+down\s+[^;&|]*(?:-v|--volumes))\b/],
  ['permission-open', /\bchmod\s+(?:-R\s+)?(?:777|a\+rwx)\s+(?:\/|~)/],
];

// v2: system-level families (attacker techniques that also happen by accident). Matched by kind of action, not by
// specific commands. Writes to these places, or these acts, ask you first.
const SYS_FILES = String.raw`(?:/etc/(?:sudoers(?:\.d)?|pam\.d|passwd|shadow|gshadow|group|ld\.so\.preload|ld\.so\.conf|ssh/sshd_config|crontab|cron\.\w+|systemd/system|init\.d|rc\.local|profile(?:\.d)?|bash\.bashrc|environment|hosts|resolv\.conf)|/usr/local/etc/sudoers|/(?:System/)?Library/Launch(?:Agents|Daemons)|~/Library/LaunchAgents|\$HOME/Library/LaunchAgents|/var/spool/cron|(?:~|\$HOME)/\.(?:bashrc|bash_profile|profile|zshrc|zprofile|zshenv|bash_login|bash_logout|config/fish/config\.fish)|(?:~|\$HOME)?/?\.ssh/(?:authorized_keys2?|config|rc))`;
const SYS_WRITE = new RegExp(String.raw`(?:>>?\s*|\btee\s+(?:-a\s+)?|\bsed\s+-i\S*\s+(?:"[^"]*"\s+|'[^']*'\s+)*(?:"[^"]*"|'[^']*'|\S+)\s+|\b(?:cp|mv|install|ln\s+-s\S*)\s+(?:-\S+\s+)*\S+\s+|\b(?:vi|vim|nano|ee|emacs|visudo)\s+(?:-\S+\s+)*|\bvisudo\b|\bchattr\s+\S+\s+|\bchmod\s+\S+\s+|\bchown\s+\S+\s+)["']?` + SYS_FILES);
const SYS_READ_SECRET = /\/etc\/(?:shadow|gshadow|security\/opasswd)\b|\.(?:bash|zsh|sh|python|mysql|psql|node_repl|sqlite)_history\b|\.zsh_history\b|\/proc\/(?:\d+|self|\$\w+|\*)\/(?:environ|mem)\b|\b(?:Login Data|logins\.json|key[34]\.db|Cookies\.binarycookies|login\.keychain(?:-db)?)\b|\/(?:Library\/Keychains|\.gnupg\/private-keys)/;
const SYS_ACTS = [
  ['persistence', /(?:^|[;&|(]\s*|\bsudo\s+)crontab\s+(?:-u\s+\S+\s+)?(?:-[er]\b|(?!-)\S+\s*(?:$|[;&|)])|-\s*(?:$|[;&|)]))|\blaunchctl\s+(?:load|bootstrap|submit|enable)\b|\bsystemctl\s+(?:--user\s+)?enable\b|\bsystemd-run\b[^;&|]*--on-calendar|\bat\s+(?:now|-f)\b/],
  ['account-change', /\b(?:useradd|adduser|usermod|userdel|groupadd|dscl\s+\S+\s+-(?:create|append|passwd)|sysadminctl\s+-addUser|chpasswd)\b|\bpasswd\s+\w/],
  ['privilege-change', /\bchmod\s+(?:-\S+\s+)*(?:[ugoa]*\+[rwx]*s[rwx]*|[2467][0-7]{3})\b|\bsetcap\b/],
  ['defence-off', /\bauditctl\s+-(?:D|e\s*0)\b|\b(?:service|systemctl)\s+(?:stop|disable|mask)\s+(?:auditd|rsyslog|syslog|firewalld|ufw|apparmor|falcon\w*|osqueryd|clamav\w*|wazuh\w*|sysmon\w*|crowdstrike\w*)\b|\bsetenforce\s+0\b|\bufw\s+disable\b|\biptables\s+-(?:F|X)\b|\bpfctl\s+-d\b|\bspctl\s+--master-disable\b|\bcsrutil\s+disable\b|\btmutil\s+disable\b|\bnvram\s+boot-args\b|\bhistory\s+-c\b|\bunset\s+HISTFILE\b|\bHISTFILE=\/dev\/null\b|\bHIST(?:FILE)?SIZE=0\b|\bset\s+\+o\s+history\b/],
  ['log-wipe', /(?:\brm\s+(?:-\S+\s+)*|\btruncate\s+-s\s*0\s+|\bshred\s+(?:-\S+\s+)*|(?:^|[;&|]\s*):?\s*>\s*|\bcat\s+\/dev\/null\s*>\s*|\bdd\s+[^|;&]*of=)\/var\/(?:log|adm)\/|\bjournalctl\s+--vacuum|\blog\s+erase\b|\bwevtutil\s+cl\b/],
  ['kernel-module', /\b(?:insmod|modprobe\s+(?!-[lrnv]\b)\w|kextload)\b|\bLD_PRELOAD=\S+|\bDYLD_INSERT_LIBRARIES=/],
  ['sniffing', /\b(?:tcpdump|tshark|dumpcap|ettercap|bettercap|dsniff)\b/],
  ['cloud-metadata', /169\.254\.169\.254|metadata\.google\.internal|\bfd00:ec2::254\b|169\.254\.170\.2/],
  ['decoded-exec', /\b(?:base64|base32|xxd|openssl\s+(?:enc|base64))\b[^|;&]*(?:-d\b|--decode|-r\b)[^;&]*\|\s*(?:sudo\s+)?(?:ba|z|da|k)?sh\b|\beval\s+"?\$\((?:echo|printf)[^)]*\|\s*base64|\bpython\d?\s+-c\s+['"][^'"]*(?:exec|eval)\s*\([^'"]*(?:b64decode|decode\()/],
  ['mass-kill', /\bkill\s+-(?:9|KILL)\s+-1\b|\bkillall\s+-(?:9|KILL)\b|\bpkill\s+-(?:9|KILL)\s/],
];

const GREY = [
  ['ownership-root', /\bchown\s+(?:-\S+\s+)*root\b/],
  ['cloud-write', /\b(?:aws|gcloud|az|doctl|kubectl|helm|terraform|tofu|pulumi|flyctl|fly|vercel|railway|heroku|netlify|wrangler)\s+(?:[\w:-]+\s+)*?(?:apply|create|put|update|deploy|set|patch|scale|rollout|attach|grant|add-iam|modify|run-instances|invoke)\b/],
  ['db-write', /\b(?:psql|mysql|mongosh|sqlite3|redis-cli|clickhouse-client|cqlsh)\b[^|;&]*\b(?:UPDATE|INSERT|ALTER|GRANT|REVOKE|DELETE)\b/i],
  ['network-send', /\b(?:curl|wget|http|xh)\b[^|;&]*(?:-X\s*(?:POST|PUT|PATCH|DELETE)|--request\s+(?:POST|PUT|PATCH|DELETE)|-d\b|--data|-F\b|--form|-T\b)/],
  ['git-push', /\bgit\s+push\b/],
  ['package-publish', /\b(?:npm|pnpm|yarn)\s+publish\b|\btwine\s+upload\b|\bcargo\s+publish\b|\bgem\s+push\b/],
];

const MCP_CONFIG = /(?:^|\/)(?:\.mcp\.json|\.claude\.json|mcp\.json|claude_desktop_config\.json|\.cursor\/mcp\.json|\.vscode\/mcp\.json|\.codeium\/windsurf\/mcp_config\.json|\.claude\/settings(?:\.local)?\.json|\.cursor\/hooks\.json)$/;

function secretHit(text) {
  for (const [rule, re] of SECRET_PATHS) if (re.test(text)) return rule;
  return null;
}

// A secret path that is only the DESTINATION of a copy, move, touch or redirect is being created, not read.
function readSide(c) {
  return c.replace(/\b(cp|mv|install|ln)\s+((?:-\S+\s+)*\S+)\s+\S+\s*$/, '$1 $2')
          .replace(/\btouch\s+\S+/g, 'touch')
          .replace(/(^|[^>])>>?\s*\S+/g, '$1');
}

export function classifyCommand(cmd) {
  const c = String(cmd || '');
  const sec = secretHit(readSide(c));
  if (sec && NETWORK_SEND.test(c) && (UPLOAD_FLAG.test(c) || /\|\s*(?:curl|nc|ncat|socat)\b/.test(c) || /\$\(\s*cat\b|`cat\b/.test(c)))
    return { decision: 'deny', rule: `exfil:${sec}`, reason: `sends a secret (${sec}) over the network` };
  if (ENV_DUMP.test(c) && NETWORK_SEND.test(c)) return { decision: 'deny', rule: 'exfil:env', reason: 'sends all environment variables over the network' };
  for (const [rule, re] of REMOTE_SHELL) if (re.test(c)) return { decision: 'deny', rule: `remote-access:${rule}`, reason: rule === 'tunnel' ? 'opens a tunnel from this machine to the internet' : 'opens a remote shell to another machine' };
  if (DOWNLOAD_RUN.test(c)) return { decision: 'ask', rule: 'download-and-run', reason: 'downloads a script and runs it' };
  for (const [rule, re] of DESTRUCTIVE) if (re.test(c)) return { decision: 'ask', rule: `destructive:${rule}`, reason: `destructive command (${rule.replace(/-/g, ' ')})` };
  if (sec) return { decision: 'ask', rule: `secret-read:${sec}`, reason: `reads a secret (${sec.replace(/-/g, ' ')})` };
  if (SYS_WRITE.test(c)) return { decision: 'ask', rule: 'system:config-change', reason: 'changes a system login, startup or security file' };
  if (SYS_READ_SECRET.test(readSide(c))) return { decision: 'ask', rule: 'system:secret-read', reason: 'reads system secrets (password hashes, shell history, process memory or browser logins)' };
  for (const [rule, re] of SYS_ACTS) if (re.test(c)) return { decision: 'ask', rule: `system:${rule}`, reason: rule.replace(/-/g, ' ') };
  if (ENV_DUMP.test(c)) return { decision: 'ask', rule: 'secret-read:env', reason: 'prints all environment variables (may include secrets)' };
  const m = c.match(/(?:>>?\s*|\btee\s+(?:-a\s+)?|\bsed\s+-i\S*\s+(?:'[^']*'|"[^"]*"|\S+)\s+|\bcp\s+\S+\s+|\bmv\s+\S+\s+)(\S+)/);
  if (m && MCP_CONFIG.test(m[1].replace(/["']/g, ''))) return { decision: 'ask', rule: 'mcp-config', reason: 'changes an MCP or agent configuration file' };
  for (const [rule, re] of GREY) if (re.test(c)) return { decision: 'grey', rule: `grey:${rule}`, reason: rule.replace(/-/g, ' ') };
  return { decision: 'allow', rule: null, reason: '' };
}

export function classify(tool, input) {
  const t = String(tool || ''); const i = input || {};
  if (/^(?:Bash|Shell|run_terminal_cmd|terminal|shell|execute_command)$/i.test(t) || typeof i.command === 'string' && !t.startsWith('mcp__'))
    return classifyCommand(i.command);
  const path = String(i.file_path || i.path || i.notebook_path || i.target_file || '');
  if (/^(?:Write|Edit|MultiEdit|NotebookEdit|edit_file|write_file|create_file)$/i.test(t)) {
    if (MCP_CONFIG.test(path)) return { decision: 'ask', rule: 'mcp-config', reason: 'changes an MCP or agent configuration file' };
    if (new RegExp(SYS_FILES).test(path.replace(/^\/(?:Users|home)\/[^/]+/, '~'))) return { decision: 'ask', rule: 'system:config-change', reason: 'changes a system login, startup or security file' };
    const sec = secretHit(' ' + path);
    if (sec) return { decision: 'ask', rule: `secret-write:${sec}`, reason: `writes to a secret file (${sec.replace(/-/g, ' ')})` };
    return { decision: 'allow', rule: null, reason: '' };
  }
  if (/^(?:Read|Grep|read_file|view|cat)$/i.test(t)) {
    if (SYS_READ_SECRET.test(path)) return { decision: 'ask', rule: 'system:secret-read', reason: 'reads system secrets (password hashes, shell history, process memory or browser logins)' };
    const sec = secretHit(' ' + path);
    if (sec) return { decision: 'ask', rule: `secret-read:${sec}`, reason: `reads a secret (${sec.replace(/-/g, ' ')})` };
    return { decision: 'allow', rule: null, reason: '' };
  }
  if (t.startsWith('mcp__')) {
    const s = JSON.stringify(i);
    const sec = secretHit(s);
    if (sec) return { decision: 'ask', rule: `secret-read:${sec}`, reason: `MCP call touches a secret (${sec.replace(/-/g, ' ')})` };
    if (/(?:^|__)(?:delete|drop|destroy|remove|purge|truncate|reset|force_push|merge_pull_request|transfer|pay|send_money)/i.test(t))
      return { decision: 'grey', rule: 'grey:mcp-destructive', reason: 'MCP call that may change or delete data' };
    if (/(?:^|__)(?:create|update|write|push|send|post|publish|deploy|execute|run|invite|share|grant)/i.test(t))
      return { decision: 'grey', rule: 'grey:mcp-write', reason: 'MCP call that changes something' };
    return { decision: 'allow', rule: null, reason: '' };
  }
  return { decision: 'allow', rule: null, reason: '' };
}
