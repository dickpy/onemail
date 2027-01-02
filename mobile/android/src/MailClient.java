package chat.onemail.mobile;

import android.text.Html;
import org.json.*;
import javax.mail.*;
import javax.mail.internet.*;
import javax.mail.util.ByteArrayDataSource;
import javax.activation.DataHandler;
import com.sun.mail.imap.IMAPFolder;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

final class MailClient {
    // Idle authenticated IMAP connections are reused for a short window so opening a
    // message or loading the next page does not repeat TCP + TLS + LOGIN every time.
    private static final long IDLE_TTL = 120_000L;
    private static final class Idle {
        final Store store;
        final long since;
        final String fingerprint;
        Idle(Store store, long since, String fingerprint) {
            this.store = store; this.since = since; this.fingerprint = fingerprint;
        }
    }
    private static final ConcurrentHashMap<String, Idle> IDLE = new ConcurrentHashMap<>();
    private static void closeQuietly(Store store) {
        if (store == null) return;
        try { if (store.isConnected()) store.close(); } catch (Exception ignored) {}
    }
    static void closeIdle(String email) {
        Idle idle = IDLE.remove(email.toLowerCase(Locale.ROOT));
        if (idle != null) closeQuietly(idle.store);
    }
    static void closeIdle() {
        for (String key : new ArrayList<>(IDLE.keySet())) closeIdle(key);
    }
    private final JSONObject account;
    private final Session session;
    MailClient(JSONObject account) throws Exception {
        this.account = account;
        Properties props = new Properties();
        for (String protocol : Arrays.asList("imaps","smtps")) {
            String key = "mail." + protocol + ".";
            props.setProperty(key+"ssl.checkserveridentity", "true");
            props.setProperty(key+"connectiontimeout", "12000");
            props.setProperty(key+"timeout", "20000");
            props.setProperty(key+"writetimeout", "20000");
        }
        props.setProperty("mail.imaps.peek","true");
        props.setProperty("mail.imaps.partialfetch","true");
        session = Session.getInstance(props);
    }

    static InternetAddress address(String value) throws Exception {
        if (value.contains("\n") || value.contains("\r")) throw new Exception("地址不能换行");
        InternetAddress a = new InternetAddress(value, true);
        a.validate();
        return a;
    }

    private void connect(Service service, String server) throws Exception {
        String host = account.getString(server).trim();
        if (!host.matches("[a-zA-Z0-9.-]+")) throw new Exception("服务器地址格式不正确");
        int port=account.getInt(server+"Port");
        if(port<1||port>65535)throw new Exception("端口应在 1 到 65535 之间");
        service.connect(host, port, address(account.getString("email")).getAddress(), account.getString("password"));
        // NetEase checks the IMAP client identity before SELECT/EXAMINE.
        if(service instanceof com.sun.mail.imap.IMAPStore && host.matches("(?i)imap[.](163[.]com|126[.]com|yeah[.]net)")){
            com.sun.mail.imap.IMAPStore imap=(com.sun.mail.imap.IMAPStore)service;
            if(imap.hasCapability("ID")){
                Map<String,String> identity=new LinkedHashMap<>();
                identity.put("name","onemail");identity.put("version","1.0.1");
                identity.put("vendor","onemail");identity.put("os","Android");
                imap.id(identity);
            }
        }
    }

    void check(boolean incoming) throws Exception {
        try(Service service=incoming?session.getStore("imaps"):session.getTransport("smtps")){
            connect(service,incoming?"imap":"smtp");
            if(incoming){
                Folder inbox=((Store)service).getFolder("INBOX");
                inbox.open(Folder.READ_ONLY);
                inbox.close(false);
            }
        }catch(AuthenticationFailedException e){
            throw new Exception((incoming?"收件":"发件")+"登录失败，请检查客户端授权码和服务开关");
        }catch(MessagingException e){
            if(String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT).contains("unsafe login"))
                throw new Exception("网易邮箱限制了新设备登录。请在网页版确认安全提醒、开启 IMAP 并重新生成授权码。");
            throw new Exception((incoming?"无法连接收件服务器":"收件已通过，无法连接发件服务器")+"，请检查 TLS、端口或网络");
        }
    }

    void send(JSONObject data, MainActivity activity) throws Exception {
        MimeMessage mail = new MimeMessage(session);
        mail.setFrom(address(account.getString("email")));
        // Bcc belongs to the SMTP envelope, never the message headers.
        List<Address> delivery=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        for(String key:new String[]{"to","cc","bcc"}){
            for(String raw:data.optString(key).split("[,;，；]")){
                if(raw.trim().isEmpty()) continue;
                InternetAddress recipient=address(raw.trim());
                if(!seen.add(recipient.getAddress().toLowerCase(Locale.ROOT)))throw new Exception("请移除重复的收件地址");
                delivery.add(recipient);
                if(!key.equals("bcc"))mail.addRecipient(key.equals("to")?Message.RecipientType.TO:Message.RecipientType.CC,recipient);
            }
            if(key.equals("to") && delivery.isEmpty())throw new Exception("请填写收件人");
        }
        String thread=data.optString("thread");
        if(thread.matches("<[^<>\\s]+@[^<>\\s]+>")){
            mail.setHeader("In-Reply-To",thread);
            mail.setHeader("References",thread);
        }
        mail.setSubject(data.getString("subject").replaceAll("[\\r\\n]"," "), "UTF-8");
        JSONArray files=data.optJSONArray("attachments");
        if(files==null || files.length()==0) mail.setText(data.getString("body"),"UTF-8");
        else {
            if(files.length()>6) throw new Exception("最多添加 6 个附件");
            MimeMultipart parts=new MimeMultipart("mixed");
            MimeBodyPart text=new MimeBodyPart();
            text.setText(data.getString("body"),"UTF-8");
            parts.addBodyPart(text);
            int remaining=8*1024*1024;
            for(int i=0;i<files.length();i++){
                JSONObject item=files.getJSONObject(i);
                byte[] bytes;
                if(item.has("source")) {
                    JSONObject source=item.getJSONObject("source");
                    JSONObject request=new JSONObject().put("id",source.getString("id")).put("path",source.getString("path"))
                        .put("name",item.getString("name")).put("remaining",remaining);
                    bytes=(byte[])run("reuse",request,activity);
                } else bytes=activity.attachment(item.getString("token"),remaining);
                remaining-=bytes.length;
                MimeBodyPart file=new MimeBodyPart();
                file.setDataHandler(new DataHandler(new ByteArrayDataSource(bytes,"application/octet-stream")));
                file.setFileName(MimeUtility.encodeText(item.getString("name").replaceAll("[\\r\\n]",""),"UTF-8",null));
                parts.addBodyPart(file);
            }
            mail.setContent(parts);
        }
        mail.setSentDate(new Date());
        mail.saveChanges();
        try (Transport transport = session.getTransport("smtps")) {
            connect(transport,"smtp");
            transport.sendMessage(mail,delivery.toArray(new Address[0]));
        }
    }

    private static String category(IMAPFolder folder) throws MessagingException {
        String name=folder.getName().toLowerCase(Locale.ROOT);
        String kind="folder";
        for(String attr:folder.getAttributes()){
            String tag=attr.toLowerCase(Locale.ROOT);
            if(tag.equals("\\noselect") || tag.equals("\\nonexistent")) return "";
            if(Arrays.asList("\\sent","\\trash","\\drafts","\\junk","\\archive").contains(tag)) kind=tag.substring(1);
        }
        if(!kind.equals("folder"))return kind;
        if(name.matches("sent( mail| items| messages)?|已发送|已发送邮件"))return "sent";
        if(name.matches("drafts?|草稿箱|草稿"))return "drafts";
        if(name.matches("trash|deleted items|已删除|垃圾箱"))return "trash";
        if(name.matches("spam|junk( e-mail)?|垃圾邮件"))return "junk";
        if(name.matches("archives?|归档"))return "archive";
        return kind;
    }

    private static JSONArray folders(Store store) throws MessagingException, JSONException {
        JSONArray folders=new JSONArray();
        for(Folder raw:store.getDefaultFolder().list("*")) {
            if("INBOX".equalsIgnoreCase(raw.getFullName()))continue;
            String kind=category((IMAPFolder)raw);
            if(kind.isEmpty())continue;
            String label=raw.getFullName();
            if(kind.equals("sent"))label="已发送";
            if(kind.equals("drafts"))label="服务器草稿";
            if(kind.equals("trash"))label="已删除";
            if(kind.equals("junk"))label="垃圾邮件";
            if(kind.equals("archive"))label="归档";
            folders.put(new JSONObject().put("path",raw.getFullName()).put("label",label).put("kind",kind));
        }
        return folders;
    }

    private static JSONObject header(IMAPFolder inbox, Message mail, boolean outgoing) throws Exception {
        Address[] from = outgoing?mail.getRecipients(Message.RecipientType.TO):mail.getFrom();
        InternetAddress a = from != null && from.length > 0 ? (InternetAddress)from[0] : null;
        Date date = mail.getReceivedDate();
        if (date == null) date = mail.getSentDate();
        return new JSONObject().put("id",inbox.getUIDValidity()+"-"+inbox.getUID(mail))
            .put("email",a==null?"":a.getAddress())
            .put("name",a==null?(outgoing?"无收件人":"未知发件人"):a.getPersonal()==null?a.getAddress():a.getPersonal())
            .put("subject",mail.getSubject()==null?"（无主题）":mail.getSubject())
            .put("date",date==null?0:date.getTime())
            .put("star",mail.isSet(Flags.Flag.FLAGGED))
            .put("unread",!mail.isSet(Flags.Flag.SEEN));
    }

    // HTML is parsed into a restricted React tree. Never hand it to a WebView as a document.
    private static void inline(Part part,JSONObject result)throws Exception{
        String[] ids=part.getHeader("Content-ID");
        if(ids==null||ids.length==0||part.getSize()<1||part.getSize()>700000)return;
        String cid=ids[0].replace("<","").replace(">","").trim();
        String mime=part.getContentType().split(";")[0].trim().toLowerCase(Locale.ROOT);
        if(!mime.matches("image/(jpeg|png|webp|gif)")||cid.isEmpty())return;
        JSONObject images=result.optJSONObject("inline");
        if(images==null){images=new JSONObject();result.put("inline",images);}
        if(images.length()>=8||result.optInt("_bytes")+part.getSize()>1100000)return;
        try(java.io.InputStream stream=part.getInputStream()){
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
            byte[] buf=new byte[8192];
            for(int n;(n=stream.read(buf))!=-1;){
                if(bytes.size()+n>700000||result.optInt("_bytes")+bytes.size()+n>1100000)return;
                bytes.write(buf,0,n);
            }
            result.put("_bytes",result.optInt("_bytes")+bytes.size());
            images.put(cid,"data:"+mime+";base64,"+java.util.Base64.getEncoder().encodeToString(bytes.toByteArray()));
        }
    }
    private static void content(Part part, String path, JSONObject result, int depth, boolean includeText) throws Exception {
        if (depth>8 || result.getJSONArray("files").length()>=40) return;
        if(includeText&&part.isMimeType("image/*")&&!Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition())){
            try{inline(part,result);}catch(Exception ignored){}
        }
        if (Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition()) ||
            (part.getFileName()!=null && !Part.INLINE.equalsIgnoreCase(part.getDisposition()))) {
            String name = part.getFileName()==null?"附件":MimeUtility.decodeText(part.getFileName());
            result.getJSONArray("files").put(new JSONObject().put("name",name).put("path",path).put("size",part.getSize()));
        } else if (part.isMimeType("multipart/*")) {
            Multipart parts=(Multipart)part.getContent();
            for(int i=0;i<Math.min(80,parts.getCount());i++)
                content(parts.getBodyPart(i),path+"/"+i,result,depth+1,includeText);
        } else if (includeText && (part.isMimeType("text/plain")||part.isMimeType("text/html"))) {
            boolean rich=part.isMimeType("text/html");
            if(result.has(rich?"html":"body"))return;
            if(part.getSize()>1024*1024){result.put("incomplete",true);return;}
            try{
                String text=String.valueOf(part.getContent()).trim();
                if(text.isEmpty())return;
                int limit=rich?350000:100000;
                if(text.length()>limit)result.put("incomplete",true);
                result.put(rich?"html":"body",text.substring(0,Math.min(limit,text.length())));
            }catch(java.io.IOException|MessagingException e){result.put("incomplete",true);}
        }
    }

    private static JSONObject detail(Message mail)throws Exception {
        JSONObject result=new JSONObject().put("files",new JSONArray());
        result.put("thread",((MimeMessage)mail).getMessageID());
        Address[] replyTo=mail.getReplyTo();
        if(replyTo!=null && replyTo.length>0 && replyTo[0] instanceof InternetAddress)
            result.put("replyTo",((InternetAddress)replyTo[0]).getAddress());
        content(mail,"",result,0,true);
        result.remove("_bytes");
        if(!result.has("body")&&result.has("html")){
            String plain=Html.fromHtml(result.getString("html"),Html.FROM_HTML_MODE_COMPACT).toString().trim();
            result.put("body",plain.substring(0,Math.min(100000,plain.length())));
        }
        return result;
    }

    Object run(String action, JSONObject data, MainActivity activity) throws Exception {
        if ("send".equals(action)) { send(data,activity); return true; }
        String key = account.getString("email").toLowerCase(Locale.ROOT);
        String fp = fingerprint();
        Idle idle = IDLE.remove(key);
        if (idle != null) {
            boolean usable = idle.fingerprint.equals(fp) && idle.store.isConnected() && System.currentTimeMillis() - idle.since < IDLE_TTL;
            if (usable) {
                try {
                    Object result = operate(idle.store, action, data, activity);
                    park(key, idle.store, fp);
                    return result;
                } catch (AuthenticationFailedException auth) {
                    closeQuietly(idle.store);
                    throw auth;
                } catch (MessagingException | IOException stale) {
                    closeQuietly(idle.store);
                } catch (Exception failed) {
                    closeQuietly(idle.store);
                    throw failed;
                }
            } else closeQuietly(idle.store);
        }
        Store store = session.getStore("imaps");
        try {
            connect(store, "imap");
            Object result = operate(store, action, data, activity);
            park(key, store, fp);
            return result;
        } catch (Exception failed) {
            closeQuietly(store);
            throw failed;
        }
    }
    private String fingerprint() throws Exception {
        return account.getString("email").toLowerCase(Locale.ROOT) + '\n' + account.getString("imap").trim() + '\n' + account.getInt("imapPort") + '\n' + account.getString("password");
    }
    private static void park(String key, Store store, String fingerprint) {
        long now = System.currentTimeMillis();
        Idle previous = IDLE.put(key, new Idle(store, now, fingerprint));
        if (previous != null && previous.store != store) closeQuietly(previous.store);
        for (Map.Entry<String, Idle> entry : IDLE.entrySet())
            if (now - entry.getValue().since > IDLE_TTL && IDLE.remove(entry.getKey(), entry.getValue())) closeQuietly(entry.getValue().store);
    }
    private Object operate(Store store, String action, JSONObject data, MainActivity activity) throws Exception {
        if("folders".equals(action)) return folders(store);
        boolean remote=action.equals("folderList") || action.equals("folderRead") || action.equals("folderDownload");
        IMAPFolder inbox=(IMAPFolder)store.getFolder(remote ? data.getString("folder") : "INBOX");
        if(remote)action=action.equals("folderList")?"sync":action.equals("folderRead")?"read":"download";
        boolean write="flag".equals(action);
        inbox.open(write?Folder.READ_WRITE:Folder.READ_ONLY);
        try {
            if("prefetch".equals(action)){
                JSONArray ids=data.getJSONArray("ids");
                JSONObject batch=new JSONObject();
                String prefix=inbox.getUIDValidity()+"-";
                int bytes=0;
                for(int i=0;i<Math.min(5,ids.length()) && bytes<1200000;i++){
                    String id=ids.getString(i);
                    if(!id.startsWith(prefix))continue;
                    try{
                        Message msg=inbox.getMessageByUID(Long.parseLong(id.substring(prefix.length())));
                        if(msg==null||msg.getSize()>512000||msg.getSize()<0)continue;
                        JSONObject item=detail(msg);
                        bytes+=item.toString().length();
                        if(bytes<=1200000)batch.put(id,item);
                    }catch(Exception skipped){ /* Retry on explicit open. */ }
                }
                return batch;
            }
            if ("sync".equals(action) || "add".equals(action)) {
                JSONArray items=new JSONArray();
                int end=inbox.getMessageCount();
                boolean paged=data.has("days");
                JSONObject page=new JSONObject().put("list",items).put("cursor","");
                if (end==0) return paged?page:items;
                int limit=Math.min(100,Math.max(1,data.optInt("limit",40)));
                Message[] mails;
                boolean more=false;
                if(paged){
                    int days=Math.min(3650,Math.max(0,data.getInt("days")));
                    String cursor=data.optString("cursor");
                    if(!cursor.isEmpty()){
                        String[] chunks=cursor.split("-");
                        if(!chunks[0].equals(String.valueOf(inbox.getUIDValidity())))throw new Exception("邮件列表已变化，请刷新");
                        Message boundary=inbox.getMessageByUID(Long.parseLong(chunks[1]));
                        if(boundary==null)throw new Exception("邮件已移动，请下拉刷新");
                        end=boundary.getMessageNumber()-1;
                    }
                    if(end<1)return page;
                    if(days==0){
                        more=end>limit;
                        mails=inbox.getMessages(Math.max(1,end-limit+1),end);
                    }else{
                        Calendar since=Calendar.getInstance();
                        since.add(Calendar.DATE,1-days);
                        since.set(Calendar.HOUR_OF_DAY,0);since.set(Calendar.MINUTE,0);
                        since.set(Calendar.SECOND,0);since.set(Calendar.MILLISECOND,0);
                        Message[] found=inbox.search(new javax.mail.search.ReceivedDateTerm(
                            javax.mail.search.ComparisonTerm.GE,since.getTime()));
                        List<Message> window=new ArrayList<>();
                        for(int i=found.length-1;i>=0;i--){
                            if(found[i].getMessageNumber()>end)continue;
                            if(window.size()==limit){more=true;break;}
                            window.add(found[i]);
                        }
                        Collections.reverse(window);
                        mails=window.toArray(new Message[0]);
                    }
                    if(mails.length==0 && !data.has("retain"))return page;
                }else mails=inbox.getMessages(Math.max(1,end-limit+1),end);
                FetchProfile fields=new FetchProfile();
                fields.add(FetchProfile.Item.ENVELOPE);
                fields.add(FetchProfile.Item.FLAGS);
                fields.add(UIDFolder.FetchProfileItem.UID);
                if(!data.optBoolean("headersOnly"))fields.add(FetchProfile.Item.CONTENT_INFO);
                if(mails.length>0)inbox.fetch(mails,fields);
                if(more)page.put("cursor",inbox.getUIDValidity()+"-"+inbox.getUID(mails[0]));
                page.put("count",mails.length);
                List<Message> ordered=new ArrayList<>();
                for(int i=mails.length-1;i>=0;i--)ordered.add(mails[i]);
                // A follow-up must remain reachable after the first page fills with new mail.
                JSONArray retain=data.optJSONArray("retain");
                if(retain!=null && retain.length()>0 && data.optString("cursor").isEmpty()) {
                    String prefix=inbox.getUIDValidity()+"-";
                    long oldest=mails.length>0?inbox.getUID(mails[0]):Long.MAX_VALUE;
                    SortedSet<Long> ids=new TreeSet<>(Collections.reverseOrder());
                    for(int i=0;i<retain.length() && ids.size()<100;i++) {
                        String key=retain.optString(i);
                        if(!key.startsWith(prefix))continue;
                        try{
                            long uid=Long.parseLong(key.substring(prefix.length()));
                            if(uid>0 && uid<oldest)ids.add(uid);
                        }catch(NumberFormatException ignored){}
                    }
                    if(!ids.isEmpty()){
                        long[] requested=new long[ids.size()];
                        int j=0;
                        for(long uid:ids)requested[j++]=uid;
                        Message[] extra=inbox.getMessagesByUID(requested);
                        List<Message> older=new ArrayList<>();
                        for(Message item:extra)if(item!=null && !item.isExpunged())older.add(item);
                        if(!older.isEmpty()){
                            inbox.fetch(older.toArray(new Message[0]),fields);
                            older.sort((a,b)->Integer.compare(b.getMessageNumber(),a.getMessageNumber()));
                            ordered.addAll(older);
                        }
                    }
                }
                boolean outgoing=remote && Arrays.asList("sent","drafts").contains(category(inbox));
                for(Message m:ordered) {
                    JSONObject h=header(inbox,m,outgoing);
                    h.put("files",new JSONArray());
                    try {
                        if(!data.optBoolean("headersOnly")&&m.isMimeType("multipart/*")) content(m,"",h,0,false);
                    } catch (MessagingException | java.io.IOException malformed) {
                        h.put("incomplete",true);
                    }
                    items.put(h);
                }
                return paged?page:items;
            }
            if (write) {
                JSONArray ids=data.optJSONArray("ids");
                if(ids==null) ids=new JSONArray().put(data.getString("id"));
                long[] uids=new long[ids.length()];
                long validity=inbox.getUIDValidity();
                for(int i=0;i<ids.length();i++){
                    String[] key=ids.getString(i).split("-");
                    if(!key[0].equals(String.valueOf(validity)))throw new Exception("请刷新收件箱");
                    uids[i]=Long.parseLong(key[1]);
                }
                Message[] group=inbox.getMessagesByUID(uids);
                if(group.length!=uids.length || Arrays.asList(group).contains(null)) throw new Exception("部分邮件已移除，请刷新");
                boolean star="star".equals(data.getString("flag"));
                inbox.setFlags(group,new Flags(star?Flags.Flag.FLAGGED:Flags.Flag.SEEN),star?data.getBoolean("value"):!data.getBoolean("value"));
                return true;
            }
            String[] uid=data.getString("id").split("-");
            if (!uid[0].equals(String.valueOf(inbox.getUIDValidity()))) throw new Exception("请刷新收件箱");
            Message mail=inbox.getMessageByUID(Long.parseLong(uid[1]));
            if (mail==null) throw new Exception("邮件已移除");
            boolean reuse="reuse".equals(action);
            if ("download".equals(action) || "preview".equals(action) || reuse) {
                Part part=mail;
                for(String index:data.getString("path").split("/")) {
                    if(!index.isEmpty()) part=((Multipart)part.getContent()).getBodyPart(Integer.parseInt(index));
                }
                if (part.getFileName()==null && !Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition())) throw new Exception("附件不存在");
                if (reuse || "preview".equals(action)) {
                    int max=reuse?data.getInt("remaining"):256*1024;
                    if(reuse && !data.getString("name").equals(part.getFileName()==null?"附件":MimeUtility.decodeText(part.getFileName())))
                        throw new Exception("原附件已变更，请重新选择");
                    try (java.io.InputStream in=part.getInputStream()) {
                        java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
                        byte[] buffer=new byte[4096];
                        for(int n;(n=in.read(buffer))!=-1;){
                            if(out.size()+n>max) throw new Exception(reuse?"附件合计不能超过 8 MB":"附件超过 256 KB，请保存后查看");
                            out.write(buffer,0,n);
                        }
                        return reuse?out.toByteArray():out.toString("UTF-8");
                    }
                }
                activity.saveFile(part,data.getString("name"));
                return true;
            }
            return detail(mail);
        } finally { inbox.close(false); }
    }
}
