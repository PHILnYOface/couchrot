from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from pymongo.mongo_client import MongoClient
from pymongo.server_api import ServerApi
from bson.objectid import ObjectId
import requests
import bcrypt
import os
from datetime import datetime, timezone


class User(BaseModel):
    username: str
    password: str

class Group(BaseModel):
    name: str
    public: bool
    owner: str 

class Recommendation(BaseModel):
    username: str
    group_id: str
    media_category: str  # Ensure this is part of your model if you use it
    media_data: dict 

app = FastAPI()
# Read from the environment. See Backend/.env.example. Never hardcode keys here.
omdbAPI = os.environ.get("TMDB_API_KEY", "")
rawgAPI = os.environ.get("RAWG_API_KEY", "")

# CORS middleware to allow requests from all origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

uri = os.environ["MONGODB_URI"]  # e.g. mongodb+srv://USER:PASSWORD@cluster.mongodb.net/...

# Create a new client and connect to the server
client = MongoClient(uri, server_api=ServerApi('1'))
login_db = client["loginInformation"]
library_db= client["Library"]
users_collection = login_db["users"]
userlibrary_collection = library_db["UserLibrary"]
groups_db = client["Groups"]
public_groups_collection = groups_db["publicGroup"]
private_groups_collection = groups_db["privateGroup"]
group_collection_db = client["groupCollection"]
media_library_collection = group_collection_db["mediaLibrary"]

# Send a ping to confirm a successful connection
try:
    client.admin.command('ping')
    print("Pinged your deployment. You successfully connected to MongoDB!")
except Exception as e:
    print(e)

# Endpoint to register a new user
@app.post("/register")
async def register_user(body: User):
    # check with db to validate
    if users_collection.find_one({"username": body.username}):
        raise HTTPException(status_code=400, detail="Username already exists")
    
    hashed_password = bcrypt.hashpw(body.password.encode('utf-8'), bcrypt.gensalt())

    current_time = datetime.now(timezone.utc)

    # # Insert the new user into the database
    user_id = users_collection.insert_one({
        "username": body.username, 
        "password": hashed_password
    }).inserted_id

    media = {
        'books': [],
        'movies': [],
        'shows': [],
        'games': []
    }

    userlibrary_collection.insert_one({
        "_id": user_id, 
        "username": body.username, 
        "media": media,
        "groups": [],
        "date_created": current_time,
        "last_updated": current_time
        })
    

    return {
        'success': True,
        'message': 'Registration successful',
        'username': body.username,
    }, 200
    
# Endpoint for user login
@app.post("/login")
async def login_user(body: User):
    # Check if the username exists and the password is correct
    user = users_collection.find_one({"username": body.username})
    if user:
        if bcrypt.checkpw(body.password.encode('utf-8'), user["password"]):
            return {
                'success': True, 
                'message': 'Login successful', 
                'username': body.username,
                # 'userId': str(user["_id"])
            }, 200
        else:
            raise HTTPException(status_code=401, detail="Invalid Password")
    else:
        raise HTTPException(status_code=401, detail="User not Found")

@app.get("/search")
async def search(query: str, category: str, limit: int = 10, url: str = Query(None), api_key: str = Query(None)):
    try:
        if category.lower() == 'books':
            url = "https://www.googleapis.com/books/v1/volumes"
            api_key = os.environ.get("GOOGLE_BOOKS_API_KEY", "")
            search_url = f"{url}?q={query}&key={api_key}"
            
            # Make a request to the Google Books API
            response = requests.get(search_url)
            response.raise_for_status()  # Raise an exception for any HTTP error
            data = response.json()

            # Extract relevant information from the response (e.g., book titles, authors, etc.)
            search_results = []
            for item in data.get("items", [])[:limit]:
                volume_info = item.get("volumeInfo", {})
                title = volume_info.get("title", "Unknown Title")
                subtitle = volume_info.get("subtitle", 'N/A')
                authors = volume_info.get("authors", [])
                publisher = volume_info.get("publisher", 'N/A')
                publishedDate = volume_info.get("publishedDate", 'N/A')
                description = volume_info.get("description", 'N/A')
                genre = volume_info.get("categories", 'N/A')
                image_links = volume_info.get("imageLinks", {})
                thumbnail = image_links.get("thumbnail", "")
                search_results.append({"title": title, "subtitle": subtitle, "authors": authors, "publisher": publisher, "publishDate": publishedDate, "description": description, "genre": genre, "thumbnail": thumbnail})

        elif category.lower() == 'movies':
            # Set default values for movies API
            url = "https://api.themoviedb.org/3/search/movie"
            search_url = f"{url}?query={query}&api_key={omdbAPI}"
            print(search_url)

            # Make a request to the TMDB API
            response = requests.get(search_url)
            response.raise_for_status()  # Raise an exception for any HTTP error
            data = response.json()
            # print(data)
            
            search_results = []
            for movie in data.get("results", [])[:limit]:
                title = movie.get("title", "N/A")
                poster_path = movie.get("poster_path")
                if poster_path:
                    poster_path= "http://image.tmdb.org/t/p/w200" + poster_path 
                else:
                    poster_path = "https://placehold.co/150x200.jpg?text=No\nImage"
                release_date = movie.get("release_date", "N/A")
                overview = movie.get("overview", "N/A")

                # get genre name based on IDs
                genre_ids = movie.get("genre_ids", [])
                genres = []
                for genre_id in genre_ids:
                    genre_name = get_genre_name(genre_id, category)
                    if genre_name:
                        genres.append(genre_name)
                
                search_results.append({
                    "title": title,
                    "genre": genres,
                    "poster_path": poster_path,
                    "release_date": release_date,
                    "description": overview
                })


        elif category.lower() == 'shows':
            # Set default values for shows API
            url = "https://api.themoviedb.org/3/search/tv"
            search_url = f"{url}?query={query}&api_key={omdbAPI}"
            print(search_url)


            # Make a request to the TMDB API
            response = requests.get(search_url)
            response.raise_for_status()  # Raise an exception for any HTTP error
            data = response.json()

            search_results = []
            for show in data.get("results", [])[:limit]:
                name = show.get("name", "N/A")
                id = show.get("id", '')
                poster_path = show.get("poster_path")
                if poster_path:
                    poster_path= "http://image.tmdb.org/t/p/w200" + poster_path 
                else:
                    poster_path = "https://placehold.co/150x200.jpg?text=No\nImage"
                fisrt_air_date = show.get("first_air_date", "Unknown")

                #get genre name based on IDs
                genre_ids = show.get("genre_ids", [])
                genres = []
                for genre_id in genre_ids:
                    genre_name = get_genre_name(genre_id, category)
                    if genre_name:
                        genres.append(genre_name)
                
                search_results.append({
                    "name": name,
                    "genres": genres,
                    "poster_path": poster_path,
                    "first_air_date": fisrt_air_date,
                    "id": id
                })
                print(search_results)

        elif category.lower() == 'games':
        
            url = "https://api.rawg.io/api/games"
            search_url = f"{url}?search={query}&key={rawgAPI}"

            print(search_url)

            response = requests.get(search_url)
            response.raise_for_status()
            data = response.json()

            search_results = []
            for game in data.get("results", [])[:limit]:
                name = game.get("name", "Unknown Name")
                background_image = game.get("background_image")
                release = game.get("released", "N/A")
                genre = game.get("genres")
                platforms = [platform["platform"]["name"] for platform in game.get("platforms", [])]
                print(platforms)

                search_results.append({
                    "name": name,
                    "background_image": background_image,
                    "platforms": platforms,
                    "released": release,
                    "genre": genre
                })
                
        return {"results": search_results}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Internal Server Error")

def get_genre_name(genre_id, category):
    try:
        if category.lower() == 'movies':
            url = f"https://api.themoviedb.org/3/genre/movie/list"
        elif category.lower() == 'shows':
            url = f"https://api.themoviedb.org/3/genre/tv/list"
        else:
            return None
        
        genre_url= f"{url}?api_key={omdbAPI}"
        response = requests.get(genre_url)
        response.raise_for_status()
        data = response.json()

        genres = data.get("genres", [])
        for genre in genres:
            if genre.get("id") == genre_id:
                return genre.get("name")
    
    except Exception as e:
        return None

# Sample data
categories = [ 
    {
        "category": "Books",
        "items": [
            {"title": "One Summer in Savannah", "imageUrl": "https://covers.openlibrary.org/b/isbn/9781728265742-M.jpg"},
            {"title": "Circe", "imageUrl": "https://covers.openlibrary.org/b/isbn/9781549142383-M.jpg"},
            {"title": "When Women Were Dragons", "imageUrl": "https://covers.openlibrary.org/b/isbn/9780593608081-M.jpg"},
            ]
    },
    {
        "category": "Movies",
        "items": [

        ]
    },
    {
        "category": "Music",
        "items": [

        ]
    },
    {
        "category": "TV Shows",
        "items": [

        ]
    },
]

@app.get("/items")
async def read_items():
    return categories


@app.get("/userlibrary/{username}")
async def get_user_library(username: str):
    user = userlibrary_collection.find_one({"username": username}, {"_id": 0})
    print(user)
    if user:
        return user
    else:
        raise HTTPException(status_code=404, detail="User library not found")
    

@app.get("/tv_show/{tv_show_id}")
async def fetch_tv_show_details(tv_show_id: int):
    try:
        url = f"https://api.themoviedb.org/3/tv/{tv_show_id}"
        response = requests.get(url, params={"api_key": omdbAPI})
        response.raise_for_status()
        tv_show_details = response.json()
        return tv_show_details
    except requests.RequestException as e:
        raise HTTPException(status_code=500, detail="FAiled to fetch TV show details")
    
@app.post("/add_to_library/{username}")
async def add_to_library(username: str, item: dict):
    try:
        # Update the last_updated field to the current time
        current_time = datetime.now(timezone.utc)
        # userlibrary_collection.update_one({"username": username}, {"$set": {"last_updated": current_time}})

        update_query = {"$set": {"last_updated": current_time}}

        # Construct the update operation based on the category
        update_query["$push"] = {f"media.{item['category']}": item}

        # Update the document
        userlibrary_collection.update_one({"username": username}, update_query)


        # print(item)
        # Add the item to the media array
        # userlibrary_collection.update_one({"username": username}, {"$push": {"media":{item['category']}: {"item": item}}})
        
        return {"success": True, "message": "Item added to library successfully."}
    except Exception as e:
        print(e)
        raise HTTPException(status_code=500, detail="Failed to add item to library.")
    
@app.post("/create_group")
async def create_group(group: Group):
    # Determine which collection to use based on the group's visibility
    group_collection = groups_db['publicGroup'] if group.public else groups_db['privateGroup']

    # Check if the group name already exists in the selected collection
    if group_collection.find_one({"name": group.name}):
        raise HTTPException(status_code=400, detail="Group name already exists")

    # Get the user ID of the group owner
    owner_user = users_collection.find_one({"username": group.owner})
    if not owner_user:
        raise HTTPException(status_code=404, detail="Owner not found")

    # Insert the new group into the appropriate collection
    group_data = {
        "name": group.name,
        "owner": group.owner,
        "members": [group.owner],  # Initially add the owner as the first member
        "date_created": datetime.now(timezone.utc),
        "last_updated": datetime.now(timezone.utc)
    }
    result = group_collection.insert_one(group_data)
    group_id = result.inserted_id

    # Update the owner's UserLibrary with the new group ID
    userlibrary_collection.update_one(
        {"username": group.owner},
        {"$addToSet": {"groups": str(group_id)}}  # Use $addToSet to prevent duplicate entries
    )

    # Create a corresponding entry in mediaLibrary
    media_library_entry = {
        "group_id": str(group_id),
        "group_name": group.name,
        "books": [],
        "movies": [],
        "shows": [],
        "games": []
    }
    media_library_collection.insert_one(media_library_entry)

    return {
        "success": True,
        "message": "Group and media library created successfully",
        "group_id": str(group_id)
    }

@app.post("/join_group_by_id")
async def join_group_by_id(data: dict):
    group_id = data['groupId']
    username = data['username']
    
    # Attempt to find the group in either the public or private collection
    group = groups_db['publicGroup'].find_one({"_id": ObjectId(group_id)})
    collection_used = 'publicGroup'
    if not group:
        group = groups_db['privateGroup'].find_one({"_id": ObjectId(group_id)})
        collection_used = 'privateGroup'
        if not group:
            raise HTTPException(status_code=404, detail="Group not found")

    # Check if the user is already a member
    if username in group['members']:
        raise HTTPException(status_code=400, detail="User already a member of the group")
    
    # Add the user to the group's members list
    update_result = groups_db[collection_used].update_one(
        {"_id": ObjectId(group_id)},
        {"$push": {"members": username}}
    )
    if not update_result.modified_count:
        raise HTTPException(status_code=500, detail="Failed to join the group")

    # Find user's UserLibrary document and add the group_id to the 'groups' array
    user_library = userlibrary_collection.find_one({"username": username})
    if not user_library:
        raise HTTPException(status_code=404, detail="User library not found")
    
    userlibrary_collection.update_one(
        {"username": username},
        {"$addToSet": {"groups": group_id}}  # Use $addToSet to prevent duplicate entries
    )

    return {"success": True, "message": "User added to group successfully"}

@app.get("/search_public_groups")
async def search_public_groups(query: str):
    # Search only within public groups
    cursor = groups_db['publicGroup'].find({"name": {"$regex": query, "$options": "i"}})
    groups = await cursor.to_list(length=100)  # Adjust length based on your needs
    return groups

@app.get("/public_groups")
async def get_public_groups():
    # This query excludes the '_id' field and includes only the 'name' field
    groups = list(public_groups_collection.find({}, {"_id": 0, "name": 1}))
    print(groups)  # This should now print a list of dictionaries, each with only the 'name' key
    return groups

@app.get("/user_groups/{username}")
async def get_user_groups(username: str):
    user_library = userlibrary_collection.find_one({"username": username})
    if not user_library:
        raise HTTPException(status_code=404, detail="User library not found")

    group_ids = user_library.get("groups", [])
    print(group_ids)
    groups_data = []

    for group_id in group_ids:
        group_media = media_library_collection.find_one({"group_id": group_id})
        if group_media:
            group_info = {
                "id": group_media["group_id"],
                "group_name": group_media["group_name"],
                "books": group_media["books"],
                "movies": group_media["movies"],
                "shows": group_media["shows"],
                "games": group_media["games"]
            }
            groups_data.append(group_info)
    print("help")
    return {"groups": groups_data}

@app.post("/recommend_media_to_group")
async def recommend_media_to_group(recommendation: Recommendation):
    print(recommendation.group_id)
    group = media_library_collection.find_one({"group_id": recommendation.group_id})
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")

    # Append the media_data to the appropriate category in the media library
    result = media_library_collection.update_one(
        {"group_id": recommendation.group_id},
        {"$push": {f"{recommendation.media_category}": recommendation.media_data}}
    )

    if result.modified_count:
        return {"message": "Media recommended to group successfully"}
    else:
        raise HTTPException(status_code=500, detail="Failed to recommend media to group")
    
@app.get("/group-media/{group_id}")
async def get_group_media(group_id: str):
    media_library = media_library_collection.find_one({"group_id": group_id})
    if not media_library:
        raise HTTPException(status_code=404, detail="Group not found")
    return media_library