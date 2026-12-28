'use strict';
const pickupIdentity = (() => {
  function element(tag, text) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    return item;
  }
  async function encode(file) {
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024)
      throw Error('Choose a JPG, PNG or WebP photo up to 10 MB.');
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = element('canvas');
      const scale = Math.min(1, 1600/Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for (const quality of [0.88,0.75,0.6]) {
        const image = canvas.toDataURL('image/jpeg',quality).split(',')[1];
        if (image && image.length <= 682660) return image;
      }
      throw Error('Try a smaller photo.');
    } finally { bitmap.close(); }
  }

  async function upload(slug,code,names,files=[]) {
    const holder = document.getElementById('identity');
    if (!holder) return;
    const panel = element('div');
    holder.replaceChildren(panel);
    const request = args => pickupApi.request('/rest/v1/rpc/pickup_identity',{p_departure:slug,p_code:code,...args});
    let saved;
    if(files.some(Boolean)) panel.textContent='Uploading ID photos… Keep this page open.';
    try { saved = await request({}); } catch {
      panel.textContent='Could not load ID options. Your check-in is saved. Refresh to retry.';
      return;
    }
    if (!Array.isArray(saved)) {
      panel.textContent=files.some(Boolean)?'Photos were not uploaded. Contact the organizer.':'';
      return;
    }
    panel.replaceChildren();
    const pending=[];
    panel.append(element('h3','Government ID · Optional'),
      element('p','For trip identity checks only. Organizers and your assigned captain can view the photo. Deleted 30 days after departure. Upload only with permission. Use a masked copy where possible.'),
      element('p','One photo per person · JPG, PNG or WebP up to 10 MB. Changing group names or phone clears these photos.'));
    names.forEach((name,index)=>{
      if (!name) return;
      const label = element('label',name);
      const input = element('input');
      input.type='file';
      input.accept='image/jpeg,image/png,image/webp';
      label.append(input);
      const send = element('button'), remove = element('button','Remove photo');
      send.type=remove.type='button';
      const state = element('p');
      state.setAttribute('role','status');
      function update(has) {
        send.textContent=has?'Replace ID photo':'Upload ID photo';
        remove.hidden=!has;
        state.textContent=has?'Photo uploaded':'No photo uploaded';
        input.value='';
      }
      update(saved.includes(index));
      async function save(clear,file=input.files[0]) {
        if (clear && !confirm('Remove this ID photo?')) return;
        send.disabled=remove.disabled=input.disabled=true;
        state.textContent='Saving…';
        try {
          const image=clear?null:await encode(file);
          const result=await request({p_pos:index,p_person:name,p_image:image});
          if (!Array.isArray(result)) throw Error('Uploads unavailable. Refresh this page.');
          update(result.includes(index));
        } catch(err) { state.textContent=err.message+' Your check-in is saved.'; }
        finally {send.disabled=remove.disabled=input.disabled=false;}
      }
      send.onclick=()=>save(false);
      remove.onclick=()=>save(true);
      panel.append(label,send,remove,state);
      if(files[index]){
        send.disabled=remove.disabled=input.disabled=true;
        state.textContent='Waiting to upload…';
        pending.push(()=>save(false,files[index]));
      }
    });
    for(const run of pending) await run();
  }

  function viewer(row,party,names,access) {
    if (!party) return;
    const box=element('details');
    box.append(element('summary','Government ID photos'));
    names.forEach((name,index)=>{
      if (!name) return;
      const button=element('button','View ID · '+name);
      button.type='button';
      const status=element('span');
      button.onclick=async()=>{
        button.disabled=true;
        status.textContent=' Loading…';
        try {
          const credentials=access?access():{};
          if (!credentials) return;
          const data=await pickupApi.request('/rest/v1/rpc/pickup_view_identity',
            {...credentials,p_party:party,p_pos:index,p_person:name});
          if (!button.isConnected || (access && credentials!==access())) return;
          if (!data?.image) {status.textContent=' No photo available';return;}
          status.textContent='';
          const dialog=element('dialog'), close=element('button','Close'), img=element('img');
          img.alt='Government ID for '+name;
          img.style.cssText='display:block;max-width:80vw;max-height:70vh';
          img.src='data:image/jpeg;base64,'+data.image;
          close.onclick=()=>dialog.close();
          const hide=()=>{if(document.hidden)dialog.close();};
          document.addEventListener('visibilitychange',hide);
          const timer=setTimeout(()=>dialog.close(),60000);
          dialog.onclose=()=>{
            clearTimeout(timer);
            document.removeEventListener('visibilitychange',hide);
            img.removeAttribute('src');
            dialog.remove();
          };
          dialog.append(close,element('p',name),img);
          box.append(dialog);
          dialog.showModal();
        } catch {status.textContent=' Unable to open photo. Try again.';}
        finally {button.disabled=false;}
      };
      box.append(button,status);
    });
    row.append(box);
  }
  return {upload,viewer};
})();
