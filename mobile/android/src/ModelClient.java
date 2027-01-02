package chat.onemail.mobile;

import org.json.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.net.HttpURLConnection;
import java.util.function.Consumer;
import java.util.*;

final class ModelClient {
    private static String stream(HttpURLConnection conn,Consumer<String> push)throws Exception{
        StringBuilder content=new StringBuilder();
        int sent=0,bytes=0;
        long tick=0;
        boolean done=false;
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8))){
            for(String line;(line=reader.readLine())!=null;){
                if((bytes+=line.length())>4000000)throw new IOException("模型响应过大");
                if(!line.startsWith("data:"))continue;
                String raw=line.substring(5).trim();
                if("[DONE]".equals(raw)){done=true;break;}
                if(raw.isEmpty())continue;
                JSONObject part=new JSONObject(raw);
                if(part.has("error"))throw new Exception("模型返回错误，请重试");
                JSONArray choices=part.optJSONArray("choices");
                if(choices==null||choices.length()==0)continue;
                JSONObject first=choices.getJSONObject(0),delta=first.optJSONObject("delta");
                if(!first.isNull("finish_reason"))done=true;
                if(delta!=null && delta.opt("content") instanceof String)content.append(delta.getString("content"));
                long now=System.nanoTime();
                if(content.length()>sent && now-tick>40000000L){
                    push.accept(content.substring(sent));
                    sent=content.length();tick=now;
                }
            }
        }
        if(!done)throw new Exception("回复中断，请重试");
        if(content.toString().trim().isEmpty())throw new Exception("模型未返回文本");
        if(content.length()>sent)push.accept(content.substring(sent));
        return content.toString();
    }
    private final JSONObject state;
    private final JSONArray items;

    ModelClient(JSONObject state, JSONObject legacy) throws Exception {
        this.state=state;
        if(!state.has("items")){
            state.put("active","").put("items",new JSONArray());
            if(legacy!=null) {
                state.getJSONArray("items").put(legacy.put("id","legacy").put("provider","custom").put("name","原有配置"));
                state.put("active","legacy");
            }
        }
        items=state.getJSONArray("items");
    }

    private int index(String id) throws Exception {
        for(int i=0;i<items.length();i++)if(items.getJSONObject(i).getString("id").equals(id))return i;
        throw new Exception("渠道不存在，请重新选择");
    }

    JSONObject describe(JSONObject result) throws Exception {
        String active=state.getString("active");
        JSONArray list=new JSONArray();
        for(int i=0;i<items.length();i++){
            JSONObject item=items.getJSONObject(i),info=new JSONObject();
            for(String key:new String[]{"id","provider","base","name","model","limit","temperature"})if(item.has(key))info.put(key,item.get(key));
            list.put(info);
        }
        return result.put("channels",list).put("active",active)
            .put("model",active.isEmpty()?"":items.getJSONObject(index(active)).getString("model"));
    }

    private static String base(String value,boolean allowHttp) throws Exception {
        String url=value.trim().replaceAll("/+$","").replaceFirst("/chat/completions$","");
        try {
            java.net.URI parsed=new java.net.URI(url);
            if(("https".equals(parsed.getScheme()) || (allowHttp&&"http".equals(parsed.getScheme()))) && parsed.getHost()!=null && parsed.getUserInfo()==null &&
               parsed.getQuery()==null && parsed.getFragment()==null && parsed.getPort()<=65535 && parsed.getPort()!=0)return url;
        } catch (java.net.URISyntaxException ignored){}
        throw new Exception("请填写完整的 HTTPS 接口根地址，不含参数或账号信息");
    }

    private JSONObject prepare(JSONObject data,boolean listing) throws Exception {
        boolean http="custom".equals(data.optString("provider"))&&data.optBoolean("allowHttp");
        String endpoint=base(data.getString("base"),http),id=data.optString("id"),secret=data.optString("key").trim();
        if(!id.isEmpty()&&secret.isEmpty()){
            JSONObject old=items.getJSONObject(index(id));
            if(!endpoint.equals(base(old.getString("base"),http)))throw new Exception("接口地址已改变，请重新输入密钥");
            secret=old.getString("key");
        }
        if(secret.isEmpty()||secret.contains("\n")||secret.contains("\r"))throw new Exception("请检查 API Key");
        String model=data.optString("model").trim(),name=data.optString("name").trim();
        if(!listing&&model.isEmpty())throw new Exception("请填写模型 ID");
        if(name.isEmpty())throw new Exception("请填写渠道名称");
        JSONObject target=new JSONObject().put("id",id).put("name",name).put("provider",data.optString("provider","custom"))
            .put("model",model).put("base",endpoint).put("key",secret).put("allowHttp",http&&endpoint.startsWith("http://"));
        if(data.has("limit")){
            int limit=data.getInt("limit");
            if(limit<1||limit>1048576)throw new Exception("请检查最大输出");
            target.put("limit",limit);
        }
        if(data.has("temperature")){
            double temp=data.getDouble("temperature");
            if(!(temp>=0&&temp<=2))throw new Exception("温度范围为 0 到 2");
            target.put("temperature",temp);
        }
        return target;
    }

    JSONObject change(String op,JSONObject data)throws Exception{
        String id=data.optString("id");
        if("activateModel".equals(op)){
            if(!id.isEmpty())index(id);
            state.put("active",id);
        }else if("removeModel".equals(op)){
            items.remove(index(id));
            if(id.equals(state.getString("active")))state.put("active","");
        }else if("model".equals(op)){
            JSONObject target=prepare(data,false);
            if(id.isEmpty()){
                id=UUID.randomUUID().toString();
                items.put(target.put("id",id));
            }else items.put(index(id),target);
            state.put("active",id);
        }else throw new Exception("未知操作");
        return state;
    }
    Object call(String op,JSONObject data)throws Exception{
        return call(op,data,null);
    }
    Object call(String op,JSONObject data,Consumer<String> push)throws Exception{
        boolean list="models".equals(op), ask="ask".equals(op);
        JSONObject ai=ask?items.getJSONObject(index(state.getString("active"))):prepare(data,list);
        URL url=new URL(base(ai.getString("base"),ai.optBoolean("allowHttp")&&"custom".equals(ai.optString("provider")))+(list?"/models":"/chat/completions"));
        HttpURLConnection conn=(HttpURLConnection)url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(ask?60000:25000);
        conn.setRequestProperty("Authorization","Bearer "+ai.getString("key"));
        try {
            if(!list){
                JSONArray messages=ask?data.getJSONArray("messages"):new JSONArray().put(new JSONObject().put("role","user").put("content","Reply with OK only."));
                JSONObject request=new JSONObject().put("model",ai.getString("model")).put("messages",messages);
                if(ask&&push!=null){
                    request.put("stream",true);
                    conn.setRequestProperty("Accept","text/event-stream, application/json");
                }
                if(ai.has("limit"))request.put("openai".equals(ai.getString("provider"))?"max_completion_tokens":"max_tokens",ai.getInt("limit"));
                if(ai.has("temperature"))request.put("temperature",ai.getDouble("temperature"));
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type","application/json");
                conn.setDoOutput(true);
                try(OutputStream os=conn.getOutputStream()){os.write(request.toString().getBytes(StandardCharsets.UTF_8));}
            }
            int status=conn.getResponseCode();
            if(status==401||status==403)throw new Exception("请检查密钥和模型访问权限 · HTTP "+status);
            if(status==429)throw new Exception("请求受限，请检查额度或稍后再试");
            if(status!=200)throw new Exception((list?"无法获取列表，可手动输入模型 ID":"模型请求失败，请检查地址、模型和参数")+" · HTTP "+status);
            if(ask&&push!=null&&String.valueOf(conn.getContentType()).toLowerCase(Locale.ROOT).contains("text/event-stream"))
                return stream(conn,push);
            StringBuilder result=new StringBuilder();
            try(Reader reader=new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8)){
                char[] buf=new char[8192];
                for(int n;(n=reader.read(buf))!=-1;){
                    if(result.length()+n>4000000)throw new Exception("模型响应过大");
                    result.append(buf,0,n);
                }
            }
            JSONObject json=new JSONObject(result.toString());
            if(list){
                Set<String> ids=new TreeSet<>();
                JSONArray rows=json.getJSONArray("data");
                for(int i=0;i<rows.length();i++){
                    JSONObject row=rows.optJSONObject(i);
                    if(row!=null&&!row.optString("id").trim().isEmpty())ids.add(row.getString("id"));
                }
                if(ids.isEmpty())throw new Exception("未发现可用模型，请手动输入模型 ID");
                return new JSONArray(ids);
            }
            JSONObject message=json.getJSONArray("choices").getJSONObject(0).getJSONObject("message");
            if(!(message.opt("content") instanceof String)||message.getString("content").trim().isEmpty())throw new Exception("服务未返回文本，请检查模型和最大输出设置");
            return ask?message.getString("content"):true;
        }catch(JSONException e){throw new Exception("返回格式不兼容，请检查接口地址和协议");}
        finally{conn.disconnect();}
    }
}
